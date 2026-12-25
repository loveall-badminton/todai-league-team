import { isHttpError } from '@sveltejs/kit';

/**
 * 例外から利用者に見せるメッセージを取り出す(クライアント・サーバ共通)。
 *
 * remote function が error(400, '…') で失敗すると、クライアントには SvelteKit の HttpError が
 * 届く。HttpError は Error を継承しないので、`e instanceof Error ? e.message : …` では
 * サーバのメッセージが捨てられ、いつも fallback が出てしまう。isHttpError で見分ける。
 */
export const NETWORK_ERROR_MESSAGE =
	'通信できませんでした。電波のよい場所で、もう一度お試しください';

/**
 * 通信が切れて fetch が失敗したときの例外か。ブラウザーごとに英語の文言が違う
 * (Chrome: Failed to fetch、Firefox: NetworkError when attempting to fetch resource.、
 * Safari: Load failed)ので、まとめて見分ける。
 */
export function isNetworkError(err: unknown): boolean {
	return (
		err instanceof TypeError &&
		/failed to fetch|networkerror|load failed|network ?error/i.test(err.message)
	);
}

export function errorMessage(err: unknown, fallback = '処理に失敗しました'): string {
	if (isHttpError(err)) return err.body.message || fallback;
	// ブラウザーの英語の文言(Failed to fetch など)をそのまま見せない
	if (isNetworkError(err)) return NETWORK_ERROR_MESSAGE;
	if (err instanceof Error) return err.message || fallback;
	return fallback;
}
