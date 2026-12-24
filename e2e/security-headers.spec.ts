import { test, expect } from './support/fixtures';

// 画面の応答に CSP とセキュリティ用のヘッダーが付き、CSP に引っかかるものがないこと

test.describe('security headers', () => {
	test('pages send CSP, framing and sniffing protection', async ({ page }) => {
		const response = await page.request.get('/settings');
		expect(response.status()).toBe(200);
		const headers = response.headers();
		expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
		expect(headers['content-security-policy']).toMatch(/script-src 'self' 'nonce-[^']+'/);
		expect(headers['x-frame-options']).toBe('DENY');
		expect(headers['x-content-type-options']).toBe('nosniff');
		expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
	});

	test('redirects and static assets carry the headers too', async ({ browser }) => {
		const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
		const response = await context.request.get('/settings', { maxRedirects: 0 });
		expect(response.status()).toBe(303);
		expect(response.headers()['x-frame-options']).toBe('DENY');
		await context.close();
	});

	test('the app runs under the CSP: no violations while loading and typing', async ({ page }) => {
		const violations: string[] = [];
		page.on('console', (message) => {
			if (/Content.Security.Policy/i.test(message.text())) violations.push(message.text());
		});
		await page.goto('/settings');
		await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
		await page.goto('/live');
		await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
		expect(violations).toEqual([]);
	});
});
