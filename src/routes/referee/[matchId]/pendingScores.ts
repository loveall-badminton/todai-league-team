import { LetReasonSchema, MatchStateSchema, SideSchema } from '#lib/domain/schemas.ts';
import { applyScoreEvent } from '#lib/domain/scoring.ts';
import type { MatchPlayer, MatchState, ScoreEventInput } from '#lib/domain/types.ts';
import { findUndoTarget } from '#lib/domain/undo.ts';
import { buildRealtimeScoreEvent } from '#lib/realtime/matchScorePayload.ts';
import * as v from 'valibot';
import { toRefereeEventView, type RefereeEventView, type RefereeLiveView } from './refereeRealtime';

/**
 * 審判画面で、まだサーバーに記録されていない得点操作。
 *
 * 通信が切れても審判が付け続けられるように、操作は端末に貯めて順に送る。
 * 画面には、サーバーの状態の上に貯めた操作を重ねて出す(withPendingScores)。
 * 点数の計算はサーバーと同じ applyScoreEvent を使う。
 */

export const PendingActionSchema = v.variant('type', [
	v.object({ type: v.literal('rally_won'), side: SideSchema }),
	v.object({
		type: v.literal('let_called'),
		reason: LetReasonSchema,
		note: v.optional(v.string())
	}),
	v.object({ type: v.literal('side_forfeited'), side: SideSchema }),
	v.object({ type: v.literal('side_retired'), side: SideSchema }),
	// restoreState は取り消す記録の直前の状態。画面に先に出すためだけに使い、サーバーには送らない
	// (サーバーは自分の記録から戻す状態を決める)。分からないときは、記録されるまで先に進めない
	v.object({ type: v.literal('undo'), restoreState: v.optional(MatchStateSchema) })
]);
export type PendingAction = v.InferOutput<typeof PendingActionSchema>;

export const PendingScoreSchema = v.object({
	/** 冪等キー。送り直しても同じ値なので、二重には記録されない */
	key: v.pipe(v.string(), v.uuid()),
	label: v.string(),
	/** この操作を付けたときに画面に出ていた状態の連番。サーバーで食い違えば断られる */
	observedSeqNo: v.pipe(v.number(), v.integer(), v.minValue(0)),
	/** 操作した時刻(ISO)。画面に重ねるときの updatedAt に使う */
	at: v.string(),
	/** 一度でも送ったら true。送ったものは、記録されたか分からないので手元で消さない */
	attempted: v.boolean(),
	action: PendingActionSchema
});
export type PendingScore = v.InferOutput<typeof PendingScoreSchema>;

export const PendingScoresSchema = v.array(PendingScoreSchema);

/** 画面に重ねた未送信の操作のイベント id */
export function pendingEventId(key: string): string {
	return `pending-${key}`;
}

export function toScoreEventInput(item: PendingScore): ScoreEventInput {
	const meta = { idempotencyKey: item.key, observedSeqNo: item.observedSeqNo };
	const action = item.action;
	switch (action.type) {
		case 'rally_won':
			return { ...meta, type: 'rally_won', side: action.side };
		case 'let_called':
			return { ...meta, type: 'let_called', reason: action.reason, note: action.note };
		case 'side_forfeited':
			return { ...meta, type: 'side_forfeited', side: action.side, reason: 'withdrawal' };
		case 'side_retired':
			return { ...meta, type: 'side_retired', side: action.side, reason: 'injury' };
		case 'undo':
			return { ...meta, type: 'undo', restoreState: action.restoreState as MatchState | undefined };
	}
}

export type PendingView = RefereeLiveView & {
	/** 画面に重ねた未送信の操作の数 */
	shown: number;
	/** 画面に重ねられない操作が送信待ち。記録されるまで次の操作は受け付けない */
	blocked: boolean;
	/** 重ねた操作が付けた連番ごとの、その直前の状態(取り消しを先に画面に出すのに使う) */
	before: Map<number, MatchState>;
};

/**
 * サーバーの状態の上に、未送信の操作を順に重ねる。
 * - 連番が今の状態より前の操作は、記録済み(またはほかの端末の記録と食い違って送れない)とみなして飛ばす
 * - 重ねられない操作(連番が先、戻す状態の分からない取り消し、計算で断られる操作)で止める
 */
export function withPendingScores(
	view: RefereeLiveView,
	items: readonly PendingScore[],
	players: MatchPlayer[]
): PendingView {
	let state = view.state;
	let events = view.events;
	let shown = 0;
	const before = new Map<number, MatchState>();

	for (const item of items) {
		if (item.observedSeqNo < state.lastSeqNo) continue;
		if (item.observedSeqNo > state.lastSeqNo)
			return { state, events, shown, blocked: true, before };
		let input = toScoreEventInput(item);
		if (input.type === 'undo') {
			if (!input.restoreState) return { state, events, shown, blocked: true, before };
			input = { ...input, targetSeqNo: findUndoTarget(events)?.seqNo };
		}
		let after: MatchState;
		try {
			after = applyScoreEvent({ state, input, players, now: item.at });
		} catch {
			return { state, events, shown, blocked: true, before };
		}
		const event: RefereeEventView = {
			...toRefereeEventView(buildRealtimeScoreEvent(input, state, after)!),
			id: pendingEventId(item.key)
		};
		before.set(after.lastSeqNo, state);
		state = after;
		events = [...events, event];
		shown += 1;
	}
	return { state, events, shown, blocked: false, before };
}

export type UndoPlan =
	/** 取り消す操作はまだ送っていない。端末から消すだけでよい */
	| { kind: 'remove' }
	/** 取り消しを送る。restoreState が分かれば、記録を待たずに画面に出せる */
	| { kind: 'send'; action: Extract<PendingAction, { type: 'undo' }> };

/** 取り消しボタンを押したときにすること。取り消せるものがなければ null */
export function planUndo(view: PendingView, items: readonly PendingScore[]): UndoPlan | null {
	const target = findUndoTarget(view.events);
	if (!target) return null;
	const last = items.at(-1);
	if (last && !last.attempted && target.id === pendingEventId(last.key)) return { kind: 'remove' };
	return { kind: 'send', action: { type: 'undo', restoreState: view.before.get(target.seqNo) } };
}
