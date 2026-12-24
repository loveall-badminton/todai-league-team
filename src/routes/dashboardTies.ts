/** 運営ホームに並べる対戦の分け方 */

import { tieStatusLabel } from '#lib/domain/tokyoLeagueLabels.ts';

export interface DashboardTie {
	status: string;
}

/** 運営が対応しないと進まない状態。対戦管理の「要対応」と同じ */
const ACTION_STATUSES = ['finished', 'lineup_submitted'];

/** まだ始まっていない状態(運営の対応待ちは除く) */
const UPCOMING_STATUSES = ['scheduled', 'lineup_pending'];

/** これからの対戦として出す件数 */
export const UPCOMING_LIMIT = 10;

export function actionReason(status: string): string | null {
	return ACTION_STATUSES.includes(status) ? tieStatusLabel(status) : null;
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
