import { chromium, type FullConfig } from '@playwright/test';
import { mkdirSync } from 'fs';
import { waitForHydrationOnLoad } from './support/fixtures';

const ADMIN = { accountId: 'testadmin', password: 'TestAdmin123', name: 'Test Admin' };

/**
 * テスト用の管理者を用意して、ログインしたセッションを e2e/.auth/user.json に保存する。
 * e2e 用の D1 は起動のたびに空になるので、最初は初回管理者の作成画面から作る。
 */
async function globalSetup(config: FullConfig) {
	// playwright.config.ts の use.baseURL(pnpm preview と別のポート)
	const baseURL = config.projects[0]?.use.baseURL;
	mkdirSync('e2e/.auth', { recursive: true });

	const browser = await chromium.launch({ headless: true });
	const context = await browser.newContext({ baseURL });
	const page = waitForHydrationOnLoad(await context.newPage());
	page.on('pageerror', (err) => console.error(`[PAGE ERROR] ${err.message}`));
	page.on('console', (msg) => {
		if (msg.type() === 'error') console.error(`[PAGE console.error] ${msg.text()}`);
	});

	try {
		// 管理者がまだいなければ、初回管理者の作成フォームが出る
		await page.goto('/auth/bootstrap');
		const bootstrapForm = page.locator('input[name^="accountId/"]');
		const alreadyCreated = page.getByText('初回管理者は作成済みです');
		await bootstrapForm.or(alreadyCreated).first().waitFor();
		if (await bootstrapForm.isVisible()) {
			await page.fill('input[name^="accountId/"]', ADMIN.accountId);
			await page.fill('input[name^="name/"]', ADMIN.name);
			await page.fill('input[name^="password/"]', ADMIN.password);
			await page.locator('button[type="submit"]').click();
			await page.waitForURL((url) => !url.pathname.startsWith('/auth/bootstrap'));
		}

		if (!new URL(page.url()).pathname.startsWith('/auth/login')) await page.goto('/auth/login');
		if (new URL(page.url()).pathname.startsWith('/auth/login')) {
			await page.fill('input[name^="accountId/"]', ADMIN.accountId);
			await page.fill('input[name^="password/"]', ADMIN.password);
			await page.locator('button[type="submit"]').click();
			await page.waitForURL((url) => !url.pathname.startsWith('/auth/'), { timeout: 15_000 });
		}

		await context.storageState({ path: 'e2e/.auth/user.json' });
	} catch (error) {
		const text = await page
			.locator('body')
			.innerText()
			.catch(() => '');
		console.error('[SETUP] FAILED at', page.url(), text.substring(0, 300));
		throw new Error('Could not authenticate testadmin.', { cause: error });
	} finally {
		await browser.close();
	}
}

export default globalSetup;
