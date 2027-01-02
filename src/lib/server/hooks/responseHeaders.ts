import type { Handle } from '@sveltejs/kit/hooks';
import { withSecurityHeaders } from '#lib/server/securityHeaders.ts';

/**
 * 認証も DB も通さずに返す静的ファイル。ふつうは Workers Static Assets が Worker より前に返し、
 * キャッシュの指定もアダプターが書く _headers が付ける。Worker に届くのは、ないファイル(404)だけ
 */
export function isStaticAsset(pathname: string): boolean {
	return (
		pathname.startsWith('/_app/immutable/') ||
		pathname.startsWith('/favicon') ||
		pathname === '/robots.txt' ||
		pathname === '/_app/version.json'
	);
}

/** すべての応答にセキュリティ用のヘッダーを付ける(静的ファイルや 401 / 303 も) */
export const handleSecurityHeaders: Handle = async ({ event, resolve }) =>
	withSecurityHeaders(await resolve(event), event.url);

/**
 * ログイン済みユーザー向けの応答は、内容がユーザーごとに異なりうる
 * (例: /live のレイアウトはチームアカウントにだけ未提出オーダーを返す、/live/tasks は SSR)。
 * 会場 Wi-Fi のプロキシ等の共有キャッシュに載らないよう、明示指定が無ければ private にする。
 * D1 負荷の軽減はレスポンスキャッシュではなく、サーバー側の layeredCache で行っている。
 */
export const handlePrivateCache: Handle = async ({ event, resolve }) => {
	const response = await resolve(event);
	if (event.locals.user && response.status !== 101 && !response.headers.has('cache-control')) {
		response.headers.set('cache-control', 'private, no-cache');
	}
	return response;
};
