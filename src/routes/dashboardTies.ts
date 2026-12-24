/** 運営ホームに並べる対戦の分け方 */

export interface DashboardTie {
	status: string;
}

/** 運営が対応しないと進まない状態と、その理由。対戦管理の「要対応」と同じ */
const ACTION_REASONS: Record<string, string> = {
	finished: '結果確認待ち',
	lineup_submitted: 'オーダー承認待ち'
};

/** まだ始まっていない状態(運営の対応待ちは除く) */
const UPCOMING_STATUSES = ['scheduled', 'lineup_pending'];

/** これからの対戦として出す件数 */
export const UPCOMING_LIMIT = 10;

export function actionReason(status: string): string | null {
	return ACTION_REASONS[status] ?? null;
}

/**
 * 対戦を、運営ホームの3つの欄に分ける。どれも対戦管理と同じ並び(表示順)のまま。
 * - needsAction: 結果確認待ちとオーダー承認待ち
 * - playing: 進行中
 * - upcoming: まだ始まっていないもの(先頭から UPCOMING_LIMIT 件)
 */
export function groupDashboardTies<T extends DashboardTie>(ties: readonly T[]) {
	return {
		needsAction: ties.filter((t) => actionReason(t.status) !== null),
		playing: ties.filter((t) => t.status === 'playing'),
		upcoming: ties.filter((t) => UPCOMING_STATUSES.includes(t.status)).slice(0, UPCOMING_LIMIT)
	};
}
