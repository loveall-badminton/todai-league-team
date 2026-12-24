import { sequence } from '@sveltejs/kit/hooks';
import { handleAuth } from '#lib/server/hooks/auth.ts';
import {
	handlePrivateCache,
	handleSecurityHeaders,
	handleStaticAssetCache
} from '#lib/server/hooks/responseHeaders.ts';
import { handleLiveSocket } from '#lib/server/realtime/liveSocket.ts';

// 前の handle ほど外側で、応答には後ろから順に手が入る。
// 1. すべての応答にセキュリティ用のヘッダー
// 2. 静的ファイルのキャッシュ指定
// 3. ログイン済みユーザー向けの応答を private にする(locals.user は 4 が入れる)
// 4. 認証(未ログインならここで 401 / 303)
// 5. ライブ更新の WebSocket をリアルタイム用 Worker へ
export const handle = sequence(
	handleSecurityHeaders,
	handleStaticAssetCache,
	handlePrivateCache,
	handleAuth,
	handleLiveSocket
);
