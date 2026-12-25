/**
 * Storybook の見本に使う試合のデータ。点の流れは本物の点数計算(applyScoreEvent)で進めるので、
 * サーブ権やスコア表の並びは本番と同じになる。
 */
import { applyScoreEvent, createInitialMatchState } from '#lib/domain/scoring.ts';
import type { EventRow } from '#lib/domain/scoresheet.ts';
import type { MatchPlayer, MatchState, ScoreEventInput, Side } from '#lib/domain/types.ts';

/** 男子ダブルス1 の 4 人(A: 東大赤門クラブ、B: 本郷シャトルズ) */
export const doublesPlayers: MatchPlayer[] = [
	{ id: 'a1', side: 'A', order: 1, name: '山田 太郎', teamName: '東大赤門クラブ' },
	{ id: 'a2', side: 'A', order: 2, name: '佐藤 健', teamName: '東大赤門クラブ' },
	{ id: 'b1', side: 'B', order: 1, name: '鈴木 一郎', teamName: '本郷シャトルズ' },
	{ id: 'b2', side: 'B', order: 2, name: '高橋 翔', teamName: '本郷シャトルズ' }
];

/** 団体戦の得点ルール: 15 点 2 ゲーム先取 */
const scoring = {
	maxGames: 3,
	gamesToWin: 2,
	pointsToWin: 15,
	winBy: 2,
	maxPoints: 21,
	midGameIntervalPoint: 8
};

type Step =
	| { type: 'start'; server: string; receiver: string }
	| { type: 'game'; gameNo: number; server: string; receiver: string }
	| { type: 'rallies'; sides: string };

/**
 * 手順どおりに試合を進め、最後の状態とスコア表のイベントを返す。
 * rallies の sides は 'AABAB…' のように、ラリーを取った側を順に並べる。
 */
export function playMatch(steps: Step[]): { state: MatchState; events: EventRow[] } {
	let state = createInitialMatchState({
		matchId: 'm-story',
		tournamentId: 't-story',
		courtId: null,
		discipline: 'MD',
		now: '2026-12-01T09:00:00.000Z',
		scoring
	});
	const events: EventRow[] = [];

	function apply(input: ScoreEventInput, row: Partial<EventRow>) {
		const before = state;
		state = applyScoreEvent({ state, input, players: doublesPlayers, now: before.updatedAt });
		const game = state.games.find((g) => g.gameNo === before.currentGameNo);
		events.push({
			seqNo: state.lastSeqNo,
			eventType: input.type,
			side: null,
			gameNo: null,
			scoreAAfter: null,
			scoreBAfter: null,
			serverPlayerIdBefore: before.service?.serverPlayerId ?? null,
			serverPlayerIdAfter: state.service?.serverPlayerId ?? null,
			receiverPlayerIdBefore: before.service?.receiverPlayerId ?? null,
			receiverPlayerIdAfter: state.service?.receiverPlayerId ?? null,
			targetSeqNo: null,
			...(input.type === 'rally_won'
				? { scoreAAfter: game?.score.A ?? null, scoreBAfter: game?.score.B ?? null }
				: {}),
			...row
		});
	}

	for (const step of steps) {
		const base = { idempotencyKey: `k${state.lastSeqNo}`, observedSeqNo: state.lastSeqNo };
		if (step.type === 'start') {
			apply(
				{
					...base,
					type: 'match_started',
					initialServerPlayerId: step.server,
					initialReceiverPlayerId: step.receiver
				},
				{ gameNo: 1 }
			);
		} else if (step.type === 'game') {
			apply(
				{
					...base,
					type: 'game_started',
					gameNo: step.gameNo,
					initialServerPlayerId: step.server,
					initialReceiverPlayerId: step.receiver
				},
				{ gameNo: step.gameNo }
			);
		} else {
			for (const side of step.sides) {
				apply(
					{
						idempotencyKey: `k${state.lastSeqNo}`,
						observedSeqNo: state.lastSeqNo,
						type: 'rally_won',
						side: side as Side
					},
					{ side }
				);
			}
		}
	}
	return { state, events };
}

/** 第 1 ゲームの途中(A が 9-6 でリード、A のサーブ) */
export const midGame = playMatch([
	{ type: 'start', server: 'a1', receiver: 'b1' },
	{ type: 'rallies', sides: 'AABABAABBABAABA' }
]);

/** A が 15-10、15-12 で勝った試合 */
export const finishedMatch = playMatch([
	{ type: 'start', server: 'a1', receiver: 'b1' },
	{ type: 'rallies', sides: 'AABABAABBABAABAABBABAAAB' + 'A' },
	{ type: 'game', gameNo: 2, server: 'a2', receiver: 'b2' },
	{ type: 'rallies', sides: 'ABABABBAAABABABAABBAAAAB' + 'BBA' }
]);
