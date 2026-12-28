import { bindings, defineConfig, exports } from 'cf/config';
import {
	COMPATIBILITY_DATE,
	COMPATIBILITY_FLAGS,
	observability,
	cloudflareEnvironment
} from '../../cloudflare.environments.ts';

// Durable Object だけを置く Worker。アプリの Worker がバインディングで呼ぶので、公開 URL は
// 持たない。詳細は src/index.ts。環境は --mode で選ぶ(cloudflare.environments.ts)。
export default defineConfig(({ mode }) => {
	const environment = cloudflareEnvironment(mode);
	return {
		worker: {
			name: environment.realtimeWorker,
			entrypoint: 'src/index.ts',
			compatibilityDate: COMPATIBILITY_DATE,
			compatibilityFlags: COMPATIBILITY_FLAGS,
			workersDev: false,
			previewUrls: false,
			observability: observability(mode),
			exports: {
				RealtimeLiveBoard: exports.durableObject({ storage: 'sqlite' }),
				RealtimeMatchActionCoordinator: exports.durableObject({ storage: 'sqlite' })
			},
			env: {
				// MatchActionCoordinator が得点を書き込む。アプリと同じ D1
				DB: bindings.d1(environment.d1)
			}
		}
	};
});
