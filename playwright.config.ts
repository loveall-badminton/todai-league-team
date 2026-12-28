/// <reference types="@types/node" />

import { defineConfig, devices } from '@playwright/test';

// pnpm preview(4173)と別のポート。scripts/local.mjs の e2e と合わせる
const E2E_BASE_URL = 'http://localhost:4177';

// 大会全体の設定やデータ(得点ルール、オーダー公開、決勝の組み合わせ、グループの順位)を変えたり
// 前提にしたりするテスト。ほかのテストと同時に走るとぶつかるので、ほかが終わってから 1 本で順に流す
const SHARED_STATE_SPECS = [
	'**/settings.spec.ts',
	'**/input-before-hydration.spec.ts',
	'**/groups.spec.ts',
	'**/finals.spec.ts',
	'**/finals-generation-ui.spec.ts',
	'**/tournament-simulation.spec.ts'
];

const browser = {
	...devices['Desktop Chrome'],
	storageState: 'e2e/.auth/user.json'
};

export default defineConfig({
	testDir: './e2e',
	timeout: 30000,
	expect: { timeout: 10000 },
	// ファイルごとに並べて流す(同じファイルの中は順に)。テストはそれぞれ別のチームと対戦を作る
	fullyParallel: false,
	forbidOnly: !!process.env.CI,
	// 手元でも 1 回だけ流し直す。マシンが重いと、正しいテストがときどき時間切れで落ちるため。
	// 流し直して通ったテストは flaky として一覧に出るので、本当に不安定なものは見分けられる
	retries: process.env.CI ? 2 : 1,
	workers: process.env.CI ? 2 : 4,
	// Mac のスリープなどで止まったとき、いつまでも待たずに打ち切る(ふだんは 2 分ほどで終わる)
	globalTimeout: 15 * 60_000,
	reporter: 'list',
	globalSetup: './e2e/global-setup.ts',
	use: {
		baseURL: E2E_BASE_URL,
		trace: 'on-first-retry',
		screenshot: 'only-on-failure'
	},
	projects: [
		{
			name: 'setup',
			testMatch: '**/*.setup.ts',
			testDir: './e2e'
		},
		{
			name: 'parallel',
			testMatch: '**/*.spec.ts',
			testIgnore: ['**/full-simulation.spec.ts', ...SHARED_STATE_SPECS],
			use: browser,
			dependencies: ['setup']
		},
		// pnpm test:e2e(--project=chromium)は setup → parallel → これ、の順に全部を流す
		{
			name: 'chromium',
			testMatch: SHARED_STATE_SPECS,
			workers: 1,
			use: browser,
			dependencies: ['parallel']
		},
		{
			name: 'full-sim',
			testMatch: ['**/full-simulation.spec.ts'],
			use: browser,
			dependencies: ['setup']
		}
	],
	webServer: {
		// ビルドして、空にした e2e 用の D1 でアプリとリアルタイム用 Worker を起動する(scripts/local.mjs)
		command: 'node scripts/local.mjs e2e',
		url: `${E2E_BASE_URL}/auth/login`,
		reuseExistingServer: !process.env.CI,
		timeout: 300000
	}
});
