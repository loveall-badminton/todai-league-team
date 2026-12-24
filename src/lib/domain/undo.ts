/**
 * 取り消し(undo)の対象を決める。審判画面とサーバーで同じ規則を使う。
 *
 * 取り消せるのは「直前の操作」だけ。取り消しは対象イベントの直前の状態に戻すので、
 * 対象より後に状態を変えたイベントがあると、それもまとめて消えてしまう。
 * 棄権やリタイアも直前の操作なら取り消せる(誤入力を直すため)。その前の得点は残る。
 * 紙の結果の入力(result_entered)も同じで、取り消すと入力前の状態に戻る。
 */

/** 取り消せるイベント */
export const UNDOABLE_EVENT_TYPES = [
	'rally_won',
	'correction_applied',
	'match_suspended',
	'match_resumed',
	'match_started',
	'game_started',
	'side_retired',
	'side_forfeited',
	'result_entered'
] as const;

/**
 * 取り消しの対象を探すときに読み飛ばすイベント。
 * let_called は状態を変えない。承認(match_confirmed)と承認解除(match_unconfirmed)は対になって
 * 状態を元に戻す。承認されたままなら、取り消しそのものが applyScoreEvent で拒否される。
 */
export const SKIPPED_FOR_UNDO_EVENT_TYPES = [
	'let_called',
	'match_confirmed',
	'match_unconfirmed'
] as const;

export type UndoCandidateEvent = {
	seqNo: number;
	eventType: string;
	targetSeqNo?: number | null;
};

export function isUndoableEventType(eventType: string): boolean {
	return (UNDOABLE_EVENT_TYPES as readonly string[]).includes(eventType);
}

/**
 * まだ取り消されていない、状態を変えた最後のイベント。
 * 取り消しイベント自体と、取り消し済みのイベントと、SKIPPED_FOR_UNDO_EVENT_TYPES は除く。
 */
export function findLastEffectiveEvent<T extends UndoCandidateEvent>(events: T[]): T | null {
	const undoneSeqNos = new Set(
		events
			.filter((event) => event.eventType === 'undo_applied' && event.targetSeqNo != null)
			.map((event) => event.targetSeqNo!)
	);
	const skipped: readonly string[] = ['undo_applied', ...SKIPPED_FOR_UNDO_EVENT_TYPES];
	return (
		[...events]
			.sort((a, b) => b.seqNo - a.seqNo)
			.find((event) => !skipped.includes(event.eventType) && !undoneSeqNos.has(event.seqNo)) ?? null
	);
}

/** 取り消しの対象。直前の操作が取り消せない種類なら null */
export function findUndoTarget<T extends UndoCandidateEvent>(events: T[]): T | null {
	const last = findLastEffectiveEvent(events);
	return last && isUndoableEventType(last.eventType) ? last : null;
}
