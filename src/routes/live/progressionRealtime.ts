import {
	buildProgressionFromEvents,
	type ProgressionEvent,
	type ScorePoint
} from '#lib/utils/scoreProgression.ts';
import type { LiveScoreEvent } from '#lib/realtime/channels.ts';

export type ProgressionRealtimeState = {
	byMatchId: Record<string, ScorePoint[]>;
	eventsByMatchId: Record<string, ProgressionEvent[]>;
};

export function applyRealtimeProgressionEvent(
	matchId: string,
	scoreEvent: LiveScoreEvent | undefined,
	state: ProgressionRealtimeState
): ProgressionRealtimeState | 'refresh' | null {
	if (!scoreEvent?.type) return null;

	const events = state.eventsByMatchId[matchId];
	if (!events) return 'refresh';

	// seqNo は試合内で連番。連番検証なしに追加すると、切断中の取りこぼしは
	// 欠けたまま・重複受信は二重追加になり、スコア表示(完全な MatchState から
	// 再構築)とチャートがずれる。
	const lastSeqNo = events.length > 0 ? events[events.length - 1].seqNo : 0;
	if (scoreEvent.seqNo === undefined) return 'refresh';
	if (scoreEvent.seqNo <= lastSeqNo) return null; // 受信済み(重複)は無視
	if (scoreEvent.seqNo !== lastSeqNo + 1) return 'refresh'; // 取りこぼしあり

	const nextEvent: ProgressionEvent = {
		type: scoreEvent.type,
		seqNo: scoreEvent.seqNo,
		gameNo: scoreEvent.gameNo ?? null,
		scoreA: scoreEvent.scoreA ?? null,
		scoreB: scoreEvent.scoreB ?? null,
		targetSeqNo: scoreEvent.targetSeqNo ?? null
	};

	const nextEventsByMatchId = {
		...state.eventsByMatchId,
		[matchId]: [...events, nextEvent]
	};

	return {
		eventsByMatchId: nextEventsByMatchId,
		byMatchId: {
			...state.byMatchId,
			[matchId]: buildProgressionFromEvents(nextEventsByMatchId[matchId])
		}
	};
}

export type PendingProgressionEvent = { matchId: string; event: LiveScoreEvent | undefined };

/**
 * 得点推移の読み込み中に届いたイベントを、読み込んだ結果に重ね直す。
 *
 * 読み込み結果はリクエストを受けた時点のものなので、その間の得点が欠けていることがある。
 * 結果に含まれているイベントは seqNo で重複として無視され、欠けている分だけが足される。
 * 連番が飛んでいてつなげられなかったときは needsRefresh を立てる。
 */
export function replayProgressionEvents(
	state: ProgressionRealtimeState,
	pending: readonly PendingProgressionEvent[]
): { state: ProgressionRealtimeState; needsRefresh: boolean } {
	let current = state;
	let needsRefresh = false;
	for (const { matchId, event } of pending) {
		const next = applyRealtimeProgressionEvent(matchId, event, current);
		if (next === 'refresh') {
			needsRefresh = true;
		} else if (next !== null) {
			current = next;
		}
	}
	return { state: current, needsRefresh };
}
