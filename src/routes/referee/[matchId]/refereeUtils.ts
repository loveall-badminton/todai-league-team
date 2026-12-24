import type { SelectItem } from '#lib/types/ui.ts';
import type { EntityOption } from '#lib/types/entities.ts';

export type ScoreEvent = {
	eventType: string;
	seqNo: number;
	targetSeqNo: number | null;
	side?: string | null;
	scoreAAfter?: number | null;
	scoreBAfter?: number | null;
};

type DisplaySideOrder = {
	left: 'A' | 'B';
	right: 'A' | 'B';
};

/**
 * アンドゥ対象イベントのラベルを返す。審判画面の「取り消し」ボタン表示用。
 */
export function undoLabel(
	event: ScoreEvent,
	sideAName: string,
	sideBName: string,
	displayOrder: DisplaySideOrder = { left: 'A', right: 'B' }
): string {
	if (event.eventType === 'rally_won') {
		const name = event.side === 'A' ? sideAName : event.side === 'B' ? sideBName : '?';
		const leftScore = displayOrder.left === 'A' ? event.scoreAAfter : event.scoreBAfter;
		const rightScore = displayOrder.right === 'A' ? event.scoreAAfter : event.scoreBAfter;
		return `${name} 得点 (${leftScore}–${rightScore})`;
	}
	if (event.eventType === 'match_started' || event.eventType === 'game_started')
		return 'サービス設定';
	if (event.eventType === 'match_suspended') return '中断';
	if (event.eventType === 'match_resumed') return '再開';
	if (event.eventType === 'correction_applied') return '訂正';
	if (event.eventType === 'result_entered') return '紙の結果の入力';
	if (event.eventType === 'side_retired' || event.eventType === 'side_forfeited') {
		const name = event.side === 'A' ? sideAName : event.side === 'B' ? sideBName : '?';
		return `${name} ${event.eventType === 'side_retired' ? 'リタイア' : '棄権'}`;
	}
	return event.eventType;
}

/**
 * MatchPlayer 配列を AppSelect 用の {value, label} 配列に変換する。
 */
export function playerOptions(players: EntityOption[]): SelectItem[] {
	return players.map((p) => ({ value: p.id, label: p.name }));
}

/** referee.remote の各アクションが返すエラー結果 ({ error: string }) を判定する型ガード。 */
export function hasFormError(v: unknown): v is { error: string } {
	return typeof v === 'object' && v !== null && 'error' in v && typeof v.error === 'string';
}
