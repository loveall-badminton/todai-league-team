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
