/**
 * リアルタイム用の Worker(todai-league-realtime)。Durable Object だけを置く。
 *
 * - LiveBoard: ライブ更新の WebSocket 配信と、layeredCache のグローバル L2 キャッシュ
 * - MatchActionCoordinator: 試合ごとに得点の書き込みを直列にする
 *
 * 公開 URL は持たない(workers_dev: false)。アプリの Worker が script_name つきの
 * Durable Object バインディングで呼ぶ。ブラウザの WebSocket(/parties/*)も、アプリの
 * hooks.server.ts がセッションを確かめてから転送する。
 */
// クラスは、アプリの Worker にあった古いクラス(v4 のマイグレーションで消した LiveBoard /
// MatchActionCoordinator)と区別できる名前で公開する。アプリからはバインディング LIVE_BOARD /
// MATCH_ACTION_COORDINATOR で呼ぶ。バインディング名を古いクラス名と同じにすると、Cloudflare は
// script_name で別の Worker を指していても、その古いクラスを消させない。
export { LiveBoard as RealtimeLiveBoard } from './LiveBoard';
export { MatchActionCoordinator as RealtimeMatchActionCoordinator } from './MatchActionCoordinator';

export default {
	fetch() {
		return new Response('Not found', { status: 404 });
	}
} satisfies ExportedHandler<Env>;
