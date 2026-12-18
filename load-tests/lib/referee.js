// 審判シナリオ(liveboard.js / timeout.js 共通)
//
// 実際の審判画面と同じ rallyWonCommand / undoCommand を叩く。
// 試合が終わると以降の得点入力がエラーになり、長時間の耐久テストが成り立たないため、
// 「A/B 交互に RALLIES_PER_CYCLE 回得点 → 同じ回数 undo」を繰り返して
// 試合を 0-0〜5-5 の範囲に留め続ける(11 点のインターバルにも届かない)。
// 得点も undo も 1 回ごとに LiveBoard への broadcast が発生する。

import { sleep } from 'k6';
import exec from 'k6/execution';
import { Counter } from 'k6/metrics';
import { MATCHES, REMOTE, callCommand, randomBetween } from './common.js';

export const REFEREE_COUNT = parseInt(__ENV.REFEREE_COUNT || '50', 10);
const RALLIES_PER_CYCLE = 10;
const MIN_INTERVAL = parseFloat(__ENV.RALLY_INTERVAL_MIN || '0.2');
const MAX_INTERVAL = parseFloat(__ENV.RALLY_INTERVAL_MAX || '0.5');

const scoreActions = new Counter('score_actions');

// VU ごとの状態(k6 は VU ごとにモジュールを評価するので VU 間で共有されない)
let myMatches = null;
let cursor = 0;

/**
 * 担当試合を決める。__VU は全シナリオ通しの番号なので、(__VU - 1) % REFEREE_COUNT だと
 * 2 人の審判が同じ試合を同時に入力してしまう。全 VU が同時に始まる 1 周目の
 * iterationInTest(0..REFEREE_COUNT-1 で一意)をスロットとして使う。
 */
function matchesForVu() {
	const slot = exec.scenario.iterationInTest;
	if (slot >= REFEREE_COUNT) {
		console.warn('referee slot ' + slot + ' >= REFEREE_COUNT; matches may overlap');
	}
	const vuIdx = slot % REFEREE_COUNT;
	const mine = [];
	for (let i = vuIdx; i < MATCHES.length; i += REFEREE_COUNT) mine.push(MATCHES[i]);
	return mine;
}

/** 1 iteration = 1 試合ぶんの「得点 → 同数 undo」1 サイクル */
export function refereeCycle(data) {
	if (myMatches === null) myMatches = matchesForVu();
	if (myMatches.length === 0) {
		sleep(5);
		return;
	}
	const match = myMatches[cursor % myMatches.length];
	cursor++;

	const cookie = data.refereeCookie;
	const path = '/referee/' + match.matchId;
	const tags = { match: match.matchId };

	let applied = 0;
	for (let i = 0; i < RALLIES_PER_CYCLE; i++) {
		const side = i % 2 === 0 ? 'A' : 'B';
		if (callCommand(REMOTE.rallyWon, { side: side }, cookie, path, tags)) {
			applied++;
			scoreActions.add(1);
		}
		sleep(randomBetween(MIN_INTERVAL, MAX_INTERVAL));
	}

	// 成功した回数だけ戻す(多く戻すと試合開始操作まで取り消してしまう)
	for (let i = 0; i < applied; i++) {
		if (!callCommand(REMOTE.undo, undefined, cookie, path, tags)) {
			console.error('undo failed on ' + match.matchId + '; match may drift from 0-0');
			break;
		}
		scoreActions.add(1);
		sleep(randomBetween(MIN_INTERVAL, MAX_INTERVAL));
	}
}
