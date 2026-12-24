/**
 * 得点操作が「他の端末の操作と競合した」ことによる失敗かどうかを判定する。
 *
 * エラーは DO 境界を JSON の文字列として越えてくるため、型ではなくメッセージで判定する。
 * - `Observed seqNo N does not match M`: 操作の元にした状態より新しいイベントが先に書き込まれた
 *   (applyScoreEvent の楽観的排他チェック)
 * - `UNIQUE constraint failed: score_events...`: 同じ seqNo への同時書き込み
 *   (直列化を経由しない直接書き込みのフォールバック経路で起きうる)
 */
const CONFLICT_PATTERNS = [
	/Observed seqNo \d+ does not match \d+/,
	/UNIQUE constraint failed: score_events\./
];

export const MATCH_ACTION_CONFLICT_MESSAGE =
	'他の端末で先にスコアが更新されました。最新の状態に更新したので、必要ならもう一度操作してください。';

export function isMatchActionConflictError(message: string): boolean {
	return CONFLICT_PATTERNS.some((pattern) => pattern.test(message));
}

/**
 * 記録されたかどうかが分からない失敗(タイムアウト・D1 や通信の一時的な障害)かどうか。
 * 端末は同じ冪等キーで送り直してよい(記録済みなら記録済みの結果が返り、二重には入らない)。
 */
const RETRYABLE_PATTERNS = [
	/timed out/i,
	/Network connection lost/i,
	/D1_ERROR/,
	/SQLITE_BUSY/,
	/storage operation exceeded/i,
	/internal error/i
];

export const MATCH_ACTION_RETRYABLE_MESSAGE =
	'通信が混み合っていて、記録されたか確認できませんでした。もう一度送ります。';

export function isMatchActionRetryableError(message: string): boolean {
	return RETRYABLE_PATTERNS.some((pattern) => pattern.test(message));
}

/**
 * 得点操作のエラーから、運営に見せる文を取り出す。ログで追えるよう、applyMatchActionWithDb は
 * `[matchAction:<試合>/<操作>]` を、Durable Object 経由なら `[DO:<試合>/<操作>]` も前に付けるので、
 * 画面に出すときは外す。
 */
export function matchActionErrorText(message: string): string {
	return message.replace(/^(?:\[(?:DO|matchAction):[^\]]*\]\s*)+/, '');
}
