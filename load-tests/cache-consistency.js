/**
 * LiveBoard キャッシュの整合性チェック(負荷ではなく正しさの確認用)。
 *
 * 1点入れる / 取り消すたびに、観戦者向けの対抗戦詳細・得点推移が最新の値に追従するか、
 * 無関係な対抗戦の表示が変わらないかを、実際のアプリ(Worker + LiveBoard DO + D1)に対して確かめる。
 *
 * 得点の broadcast(=キャッシュ失効)は command 応答の後に waitUntil で流れるため、
 * 応答直後の数十 ms は古い値が返り得る(実際の観戦画面は broadcast を受けてから再取得する)。
 * そこで「何 ms 以内に最新になったか」を測り、FRESH_DEADLINE_MS を超えたら失敗とする。
 * 一度最新になった後に古い値へ戻る(古い計算結果がキャッシュに混入する)ことも検出する。
 *
 * 実行例(ローカル):
 *   k6 run load-tests/cache-consistency.js -e BASE_URL=http://localhost:4175
 * 事前に scripts/seed-staging-data.ts で初期データを入れておくこと。
 */
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter, Trend } from 'k6/metrics';
import {
	BASE_URL,
	ADMIN_EMAIL,
	ADMIN_PASSWORD,
	REMOTE,
	MATCHES,
	encodeRemoteArg,
	login,
	tieIdForMatch
} from './lib/common.js';

const ROUNDS = parseInt(__ENV.ROUNDS || '30', 10);
const FRESH_DEADLINE_MS = parseInt(__ENV.FRESH_DEADLINE_MS || '2000', 10);
const POLL_INTERVAL_MS = 50;

const freshAfter = new Trend('cache_fresh_after_ms', true);
const staleReads = new Counter('cache_stale_reads');
const regressions = new Counter('cache_regressions');
const unrelatedChanged = new Counter('cache_unrelated_changed');
const roundsCompleted = new Counter('cache_rounds_completed');

export const options = {
	scenarios: {
		consistency: { executor: 'per-vu-iterations', vus: 1, iterations: 1, maxDuration: '10m' }
	},
	thresholds: {
		checks: ['rate==1'],
		cache_regressions: ['count==0'],
		cache_unrelated_changed: ['count==0'],
		cache_fresh_after_ms: ['max<' + FRESH_DEADLINE_MS],
		// 途中で例外(command 失敗等)が出たら未達になり失敗する
		cache_rounds_completed: ['count==' + ROUNDS]
	}
};

export function setup() {
	const cookie = login(ADMIN_EMAIL, ADMIN_PASSWORD);
	if (!cookie) throw new Error('admin login failed');
	return { cookie: cookie };
}

/** devalue.parse 相当(このテストで返る JSON 互換の値に限定) */
function devalueParse(text) {
	const values = JSON.parse(text);
	const hydrated = new Array(values.length);
	const done = new Array(values.length);
	function hydrate(index) {
		if (index === -1) return undefined;
		if (index < 0) return null;
		if (done[index]) return hydrated[index];
		const value = values[index];
		let out;
		if (value === null || typeof value !== 'object') {
			out = value;
		} else if (Array.isArray(value)) {
			if (typeof value[0] === 'string') {
				out = value[0] === 'Date' ? value[1] : null; // 特殊型は使わない
			} else {
				out = value.map(hydrate);
			}
		} else {
			out = {};
			for (const key of Object.keys(value)) out[key] = hydrate(value[key]);
		}
		hydrated[index] = out;
		done[index] = true;
		return out;
	}
	return hydrate(0);
}

/** キーの順序に依存しない比較用の文字列(キャッシュ経由と再計算でキー順が変わるため) */
function canonical(value) {
	if (value === null || typeof value !== 'object') return JSON.stringify(value);
	if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
	return (
		'{' +
		Object.keys(value)
			.sort()
			.map(function (k) {
				return JSON.stringify(k) + ':' + canonical(value[k]);
			})
			.join(',') +
		'}'
	);
}

function remoteResult(res) {
	if (res.status !== 200) return { ok: false, error: 'HTTP ' + res.status };
	const body = JSON.parse(res.body);
	if (body.type !== 'result') return { ok: false, error: JSON.stringify(body).slice(0, 200) };
	// remote function の戻り値は { _: <値>, ... } で包まれて返る
	const parsed = devalueParse(body.data);
	return {
		ok: true,
		data: parsed && typeof parsed === 'object' && '_' in parsed ? parsed._ : parsed
	};
}

function query(id, arg, cookie, pagePath) {
	const res = http.get(BASE_URL + '/_app/remote/' + id + '?payload=' + encodeRemoteArg(arg), {
		headers: { Cookie: cookie, 'x-sveltekit-pathname': pagePath, 'x-sveltekit-search': '' },
		tags: { kind: 'query' }
	});
	const result = remoteResult(res);
	if (!result.ok) throw new Error('query failed: ' + result.error);
	return result.data;
}

function command(id, arg, cookie, matchId) {
	const res = http.post(
		BASE_URL + '/_app/remote/' + id,
		JSON.stringify({ payload: encodeRemoteArg(arg), refreshes: [] }),
		{
			headers: {
				Cookie: cookie,
				Origin: BASE_URL,
				'Content-Type': 'application/json',
				'x-sveltekit-pathname': '/referee/' + matchId,
				'x-sveltekit-search': ''
			},
			tags: { kind: 'command' }
		}
	);
	const result = remoteResult(res);
	const value = result.ok ? result.data : null;
	if (!value || !value.scorePayload) {
		throw new Error('command failed: ' + JSON.stringify(result).slice(0, 300));
	}
	return value.scorePayload.state;
}

function tieDetailSeq(tieId, matchId, cookie) {
	const detail = query(REMOTE.tieDetail, tieId, cookie, '/live/ties/' + tieId);
	const rubber = detail.rubbers.find(function (r) {
		return r.matchId === matchId;
	});
	return rubber ? rubber.lastSeqNo : null;
}

function progressionSeq(tieId, matchId, cookie) {
	const progression = query(REMOTE.tieProgression, tieId, cookie, '/live/ties/' + tieId);
	const events = progression.eventsByMatchId[matchId] || [];
	return events.length ? events[events.length - 1].seqNo : 0;
}

/** expected の seqNo になるまで読み直し、かかった時間を返す。期限切れなら -1 */
function waitFresh(read, expected, label) {
	const start = Date.now();
	let stale = 0;
	for (;;) {
		const actual = read();
		if (actual === expected) {
			const elapsed = Date.now() - start;
			freshAfter.add(elapsed, { view: label });
			if (stale > 0) staleReads.add(stale, { view: label });
			// 最新になった直後にもう一度読み、古い値に戻らないことを確認する
			sleep(0.2);
			const again = read();
			if (again !== expected) {
				regressions.add(1, { view: label });
				console.error(label + ': regressed to ' + again + ' after ' + expected);
			}
			return elapsed;
		}
		stale++;
		if (Date.now() - start > FRESH_DEADLINE_MS) {
			console.error(label + ': still ' + actual + ', expected ' + expected);
			freshAfter.add(Date.now() - start, { view: label });
			return -1;
		}
		sleep(POLL_INTERVAL_MS / 1000);
	}
}

export default function (data) {
	const cookie = data.cookie;
	// 最初の2対抗戦(各5試合)を使い、片方に得点を入れながらもう片方が変わらないことを見る
	const tieA = tieIdForMatch(MATCHES[0].matchId);
	const tieB = tieIdForMatch(MATCHES[5].matchId);
	const tieBBefore = canonical(query(REMOTE.tieDetail, tieB, cookie, '/live/ties/' + tieB));

	for (let round = 0; round < ROUNDS; round++) {
		// 1試合につき「得点 → 得点 → 取り消し」を1組として、対抗戦 A の5試合を順に回す
		const match = MATCHES[Math.floor(round / 3) % 5].matchId;
		const isUndo = round % 3 === 2;
		const state = isUndo
			? command(REMOTE.undo, undefined, cookie, match)
			: command(REMOTE.rallyWon, { side: round % 2 === 0 ? 'A' : 'B' }, cookie, match);

		const detailMs = waitFresh(
			function () {
				return tieDetailSeq(tieA, match, cookie);
			},
			state.lastSeqNo,
			'tie-detail'
		);
		// 得点推移は取り消し(undo)後も最新イベントが undo になる
		const progressionMs = waitFresh(
			function () {
				return progressionSeq(tieA, match, cookie);
			},
			state.lastSeqNo,
			'progression'
		);
		check(null, {
			'tie-detail follows the latest point': function () {
				return detailMs >= 0;
			},
			'progression follows the latest point': function () {
				return progressionMs >= 0;
			}
		});

		const tieBNow = canonical(query(REMOTE.tieDetail, tieB, cookie, '/live/ties/' + tieB));
		if (tieBNow !== tieBBefore) {
			unrelatedChanged.add(1);
			console.error(
				'unrelated tie ' + tieB + ' changed in round ' + round + ':\n' + tieBBefore + '\n' + tieBNow
			);
		}
		roundsCompleted.add(1);
	}
}
