import { test, expect } from './support/fixtures';

const report = { kind: 'error', message: 'TypeError: boom', path: '/live', version: 'e2e' };

test.describe('画面のエラーの報告', () => {
	test('画面で起きたエラーをサーバーに送る', async ({ page }) => {
		await page.goto('/live');
		// sendBeacon で送るので、中身は Playwright から読めない。受け付けた応答で確かめる
		const accepted = page.waitForResponse(
			(response) =>
				response.url().endsWith('/api/client-errors') && response.request().method() === 'POST'
		);
		await page.evaluate(() => {
			setTimeout(() => {
				throw new Error('e2e probe');
			});
		});
		expect((await accepted).status()).toBe(204);
	});

	test('ログインしていれば受け付ける', async ({ page }) => {
		const response = await page.request.post('/api/client-errors', { data: report });
		expect(response.status()).toBe(204);
	});

	test('形の違う報告は受け付けない', async ({ page }) => {
		const response = await page.request.post('/api/client-errors', {
			data: { ...report, kind: 'other' }
		});
		expect(response.status()).toBe(400);
	});

	test('ログインしていなければ受け付けない', async ({ browser }) => {
		const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
		const response = await context.request.post('/api/client-errors', { data: report });
		expect(response.status()).toBe(401);
		await context.close();
	});
});
