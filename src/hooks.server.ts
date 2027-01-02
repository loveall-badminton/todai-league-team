import { sequence } from '@sveltejs/kit/hooks';
import { handleAuth } from '#lib/server/hooks/auth.ts';
import { handlePrivateCache, handleSecurityHeaders } from '#lib/server/hooks/responseHeaders.ts';
import { handleLiveSocket } from '#lib/server/realtime/liveSocket.ts';

// 前の handle ほど外側で、応答には後ろから順に手が入る。
// 1. すべての応答にセキュリティ用のヘッダー
// 2. ログイン済みユーザー向けの応答を private にする(locals.user は 3 が入れる)
// 3. 認証(未ログインならここで 401 / 303)
// 4. ライブ更新の WebSocket をリアルタイム用 Worker へ
// 静的ファイルのキャッシュ指定は、Static Assets が返すときにアダプターの _headers が付ける
export const handle = sequence(
	handleSecurityHeaders,
	handlePrivateCache,
	handleAuth,
	handleLiveSocket
);
