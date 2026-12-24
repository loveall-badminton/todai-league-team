import type { StorybookConfig } from '@storybook/sveltekit';
import { fileURLToPath } from 'node:url';

// 共通部品(src/lib/components)とデザインの決まり(src/stories)の見本。
// vite.config.ts は STORYBOOK=true のとき、Cloudflare の adapter と content-collections を外す。
const config: StorybookConfig = {
	stories: ['../src/**/*.stories.@(svelte|ts)'],
	addons: ['@storybook/addon-docs', '@storybook/addon-a11y', '@storybook/addon-vitest'],
	framework: { name: '@storybook/sveltekit', options: {} },
	core: { disableTelemetry: true },
	// 依存のスキャンがサーバー側の import 'cloudflare:workers' で止まらないよう、テストと同じ仮のモジュールにする
	viteFinal: (viteConfig) => {
		viteConfig.resolve ??= {};
		viteConfig.resolve.alias = {
			...viteConfig.resolve.alias,
			'cloudflare:workers': fileURLToPath(
				new URL('../src/lib/vitest-cloudflare-workers-stub.ts', import.meta.url)
			)
		};
		return viteConfig;
	}
};

export default config;
