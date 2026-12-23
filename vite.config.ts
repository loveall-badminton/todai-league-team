import adapter from '@sveltejs/adapter-cloudflare';
import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import contentCollections from '@content-collections/vite';
import { cloudflareTest } from '@cloudflare/vitest-plugin';
import { playwright } from '@vitest/browser-playwright';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const isTest = process.env.VITEST === 'true' || process.env.NODE_ENV === 'test';

// テスト時は content-collections を外す。SvelteKit の設定はどちらも同じものを使う。
const sveltekitPlugin = () =>
	sveltekit({
		compilerOptions: {
			// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
			runes: ({ filename }) =>
				filename.split(/[/\\]/).includes('node_modules') ? undefined : true,
			experimental: { async: true }
		},
		inspector: { showToggleButton: 'always' },
		// wrangler.jsonc の main(.svelte-kit/cloudflare/_worker.js)に書き出し、vite dev の
		// バインディングも同じ設定から作る。テストでは adapter を外す。adapter は
		// cloudflare:workers を開発用の仮想モジュールに差し替えるため、workerd で動くテストが
		// 本物の env を読めなくなる。
		adapter: isTest ? undefined : adapter({ config: 'wrangler.jsonc' }),
		experimental: { remoteFunctions: true },
		version: { pollInterval: 300_000 /* 5分ごとにバージョンをチェックする */ }
	});

// Node / ブラウザで動くテスト用。workerd で動く cloudflare プロジェクトには付けない。
const cloudflareWorkersStubAlias = {
	'cloudflare:workers': fileURLToPath(
		new URL('./src/lib/vitest-cloudflare-workers-stub.ts', import.meta.url)
	)
};

export default defineConfig({
	plugins: isTest
		? [tailwindcss(), sveltekitPlugin()]
		: [tailwindcss(), contentCollections(), sveltekitPlugin()],
	test: {
		expect: { requireAssertions: true },
		coverage: {
			provider: 'istanbul',
			exclude: [
				'.svelte-kit/**',
				'src/lib/server/db/schema.ts',
				'src/lib/server/db/*.schema.ts',
				'scripts/**'
			],
			thresholds: {
				statements: 90,
				branches: 80,
				functions: 90,
				lines: 90
			}
		},
		projects: [
			{
				extends: './vite.config.ts',
				// 依存スキャンが server 側の import 'cloudflare:workers' で失敗すると事前バンドルが
				// 丸ごと飛ばされ、テスト中の再最適化で svelte が二重に読み込まれる(effect_orphan)
				resolve: { alias: cloudflareWorkersStubAlias },
				test: {
					name: 'client',
					browser: {
						enabled: true,
						provider: playwright(),
						instances: [{ browser: 'chromium', headless: true }]
					},
					include: ['src/**/*.svelte.{test,spec}.{js,ts}'],
					exclude: ['src/lib/server/**'],
					setupFiles: ['./src/lib/vitest-browser-setup.ts']
				}
			},

			{
				extends: './vite.config.ts',
				resolve: { alias: cloudflareWorkersStubAlias },
				test: {
					name: 'server',
					environment: 'node',
					include: [
						'src/**/*.{test,spec}.{js,ts}',
						'workers/**/*.{test,spec}.{js,ts}',
						'scripts/**/*.{test,spec}.{js,ts}'
					],
					exclude: ['src/**/*.svelte.{test,spec}.{js,ts}', 'src/**/*.cf.{test,spec}.{js,ts}']
				}
			},

			{
				extends: './vite.config.ts',
				plugins: [
					cloudflareTest({
						main: './src/lib/vitest-cf-main.ts',
						wrangler: { configPath: './wrangler.jsonc' },
						miniflare: {
							// wrangler.jsonc の BACKUP_WORKER は外部 Worker (todai-league-backup) への
							// Service Binding。テストでは解決できないためスタブする。
							serviceBindings: {
								BACKUP_WORKER: () => new Response('backup worker stub', { status: 503 })
							}
						}
					})
				],
				test: {
					name: 'cloudflare',
					include: ['src/**/*.cf.{test,spec}.{js,ts}']
				}
			}
		]
	},
	ssr: {
		noExternal: ['@lucide/svelte', '@dnd-kit/svelte', 'svelte-sonner']
	}
});
