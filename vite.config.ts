import adapter from '@sveltejs/adapter-cloudflare';
import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import contentCollections from '@content-collections/vite';
import { cloudflareTest } from '@cloudflare/vitest-plugin';
import { storybookTest } from '@storybook/addon-vitest/vitest-plugin';
import { playwright } from '@vitest/browser-playwright';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const isTest = process.env.VITEST === 'true' || process.env.NODE_ENV === 'test';
// Storybook(pnpm storybook)も、テストと同じく Cloudflare の adapter と content-collections を外す
const isStorybook = process.env.STORYBOOK === 'true';
const withoutPlatform = isTest || isStorybook;

// テスト時は content-collections を外す。SvelteKit の設定はどちらも同じものを使う。
const sveltekitPlugin = () =>
	sveltekit({
		compilerOptions: {
			// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
			runes: ({ filename }) =>
				filename.split(/[/\\]/).includes('node_modules') ? undefined : true,
			experimental: { async: true }
		},
		// Storybook の見本の上には出さない
		inspector: isStorybook ? false : { showToggleButton: 'always' },
		// adapter は cloudflare.config.ts を読み、vite dev / preview のバインディングもそこから作る。
		// ビルドは cf deploy が読む Build Output(.cloudflare/output/v1)に書き出す。
		// テストでは adapter を外す。adapter は cloudflare:workers を開発用の仮想モジュールに
		// 差し替えるため、workerd で動くテストが本物の env を読めなくなる。
		// 手元のデータ(D1 など)の置き場所。e2e はリアルタイム用 Worker(cf dev)と同じ場所を
		// CLOUDFLARE_PERSIST_TO で渡し、同じ D1 を読み書きする。
		adapter: withoutPlatform
			? undefined
			: adapter({
					persistState: process.env.CLOUDFLARE_PERSIST_TO
						? { path: process.env.CLOUDFLARE_PERSIST_TO }
						: true
				}),
		experimental: { remoteFunctions: true },
		// インラインスクリプトは SvelteKit が nonce(プリレンダーでは hash)を付けたものだけ動かす。
		// style は bits-ui などが style 属性を使うので unsafe-inline を許す。
		// frame-ancestors で、ほかのサイトに埋め込ませない(クリックジャッキング対策)
		csp: {
			mode: 'auto',
			directives: {
				'default-src': ['self'],
				'script-src': ['self'],
				'style-src': ['self', 'unsafe-inline'],
				'img-src': ['self', 'data:', 'blob:'],
				'font-src': ['self', 'data:'],
				'connect-src': ['self'],
				'frame-ancestors': ['none'],
				'base-uri': ['self'],
				'form-action': ['self'],
				'object-src': ['none']
			}
		},
		version: { pollInterval: 300_000 /* 5分ごとにバージョンをチェックする */ }
	});

// Node / ブラウザで動くテスト用。workerd で動く cloudflare プロジェクトには付けない。
const cloudflareWorkersStubAlias = {
	'cloudflare:workers': fileURLToPath(
		new URL('./src/lib/vitest-cloudflare-workers-stub.ts', import.meta.url)
	)
};

export default defineConfig({
	plugins: withoutPlatform
		? [tailwindcss(), sveltekitPlugin()]
		: [tailwindcss(), contentCollections(), sveltekitPlugin()],
	build: {
		// 小さなフォント(4KB 未満)を CSS に埋め込まない。埋め込むと、使わない文字の範囲の
		// フォントまで、表示を止める CSS と一緒に毎回読み込まれる
		assetsInlineLimit: (file) => (/\.woff2?$/.test(file) ? false : undefined)
	},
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
				// Storybook の見本(*.stories.svelte)を1つずつブラウザで描き、アクセシビリティも調べる
				extends: './vite.config.ts',
				resolve: { alias: cloudflareWorkersStubAlias },
				plugins: [
					storybookTest({
						configDir: fileURLToPath(new URL('./.storybook', import.meta.url)),
						storybookScript: 'pnpm storybook --no-open'
					})
				],
				test: {
					name: 'storybook',
					browser: {
						enabled: true,
						provider: playwright(),
						instances: [{ browser: 'chromium', headless: true }]
					}
				}
			},

			{
				extends: './vite.config.ts',
				plugins: [
					cloudflareTest({
						main: './src/lib/vitest-cf-main.ts',
						config: './cloudflare.config.ts'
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
