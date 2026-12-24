import { isHttpError } from '@sveltejs/kit';

/**
 * 例外から利用者に見せるメッセージを取り出す(クライアント・サーバ共通)。
 *
 * remote function が error(400, '…') で失敗すると、クライアントには SvelteKit の HttpError が
 * 届く。HttpError は Error を継承しないので、`e instanceof Error ? e.message : …` では
 * サーバのメッセージが捨てられ、いつも fallback が出てしまう。isHttpError で見分ける。
 */
export function errorMessage(err: unknown, fallback = '処理に失敗しました'): string {
	if (isHttpError(err)) return err.body.message || fallback;
	if (err instanceof Error) return err.message || fallback;
	return fallback;
}
