import { bindings, defineConfig } from 'cf/config';
import {
	COMPATIBILITY_DATE,
	COMPATIBILITY_FLAGS,
	observability,
	cloudflareEnvironment
} from './cloudflare.environments.ts';

// アプリの Worker(SvelteKit)。入口は adapter-cloudflare が決めるので entrypoint は書かない。
// 環境は --mode で選ぶ(cloudflare.environments.ts)。
export default defineConfig(({ mode }) => {
	const environment = cloudflareEnvironment(mode);
	return {
		worker: {
			name: environment.appWorker,
			compatibilityDate: COMPATIBILITY_DATE,
			compatibilityFlags: COMPATIBILITY_FLAGS,
			workersDev: true,
			previewUrls: true,
			observability: observability(mode),
			env: {
				// 認証エンドポイントのレート制限(src/lib/server/ratelimit.ts)。会場では同じ Wi-Fi
				// (同一 IP)から多数がログインするため IP 単位で 30 回/分
				AUTH_RATE_LIMITER: bindings.rateLimit({
					namespace: environment.authRateLimitNamespace,
					simple: { limit: 30, period: 60 }
				}),
				DB: bindings.d1(environment.d1),
				// better-auth の署名鍵。手元では .dev.vars から読む。値は設定の外で入れる
				// (pnpm run deploy が初回に作る。docs/admin/deployment.md)
				BETTER_AUTH_SECRET: bindings.secret(),
				// Durable Object はリアルタイム用の Worker(workers/realtime)にある。バインディング名を
				// 古いクラス名(LiveBoard / MatchActionCoordinator)と同じにしないこと(AGENTS.md)
				LIVE_BOARD: bindings.durableObject({
					worker: environment.realtimeWorker,
					exportName: 'RealtimeLiveBoard'
				}),
				MATCH_ACTION_COORDINATOR: bindings.durableObject({
					worker: environment.realtimeWorker,
					exportName: 'RealtimeMatchActionCoordinator'
				})
			}
		}
	};
});
