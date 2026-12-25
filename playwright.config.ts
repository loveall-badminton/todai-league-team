/// <reference types="@types/node" />

import { defineConfig, devices } from '@playwright/test';

// pnpm preview(4173)と別のポート。scripts/local.mjs の e2e と合わせる
const E2E_BASE_URL = 'http://localhost:4177';

export default defineConfig({
	testDir: './e2e',
	timeout: 30000,
	expect: { timeout: 10000 },
	fullyParallel: false,
	forbidOnly: !!process.env.CI,
	retries: process.env.CI ? 2 : 0,
	workers: 1,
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
			name: 'chromium',
			testMatch: '**/!(full-simulation).spec.ts',
			use: {
				...devices['Desktop Chrome'],
				storageState: 'e2e/.auth/user.json'
			},
			dependencies: ['setup']
		},
		{
			name: 'full-sim',
			testMatch: ['**/full-simulation.spec.ts'],
			use: {
				...devices['Desktop Chrome'],
				storageState: 'e2e/.auth/user.json'
			},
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
