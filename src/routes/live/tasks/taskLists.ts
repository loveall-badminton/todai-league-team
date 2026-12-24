import { isTerminalRubberStatus } from '#lib/domain/matchStatus.ts';

/** オーダー/審判画面に並べる対戦 */
export interface TaskTie {
	id: string;
	status: string;
	scheduledStartAt: string | null;
	lineupDueAt: string | null;
}

/** 試合のある種目(審判が開く) */
export interface TaskRubber {
	status: string;
	matchId: string | null;
}

/** 時刻の早い順。時刻が未定(null)のものは最後 */
export function byTimeAsc<T>(getTime: (item: T) => string | null) {
	return (a: T, b: T) => {
		const ta = getTime(a);
		const tb = getTime(b);
		if (ta === tb) return 0;
		if (ta === null) return 1;
		if (tb === null) return -1;
		return ta < tb ? -1 : 1;
	};
}

/**
 * チームの対戦を、オーダーの状態で分ける。
 * - pending: 未提出(締め切りの早い順)
 * - submitted: 提出済み・試合中(開始の早い順)
 * - other: それ以外(終わったものなど。中止は出さない)
 */
export function splitLineupTies<T extends TaskTie>(ties: readonly T[]) {
	const pending = ties
		.filter((t) => t.status === 'lineup_pending')
		.toSorted(byTimeAsc((t) => t.lineupDueAt));
	const submitted = ties
		.filter((t) => t.status === 'lineup_submitted' || t.status === 'playing')
		.toSorted(byTimeAsc((t) => t.scheduledStartAt));
	const other = ties
		.filter((t) => !pending.includes(t) && !submitted.includes(t) && t.status !== 'cancelled')
		.toSorted(byTimeAsc((t) => t.scheduledStartAt));
	return { pending, submitted, other };
}

/** 試合のある種目が全部終わっていれば、審判の仕事は終わり */
function officiatingDone(rubbers: readonly TaskRubber[]): boolean {
	const playable = rubbers.filter((r) => r.matchId);
	return playable.length > 0 && playable.every((r) => isTerminalRubberStatus(r.status));
}

/** 審判を担当する対戦を、まだあるもの(active)と終わったもの(done)に分ける。どちらも開始の早い順 */
export function splitOfficiatingTies<T extends TaskTie>(
	ties: readonly T[],
	rubbersByTieId: Record<string, readonly TaskRubber[] | undefined>
) {
	const sorted = ties.toSorted(byTimeAsc((t) => t.scheduledStartAt));
	const isDone = (tie: T) => officiatingDone(rubbersByTieId[tie.id] ?? []);
	return {
		active: sorted.filter((tie) => !isDone(tie)),
		done: sorted.filter(isDone)
	};
}
