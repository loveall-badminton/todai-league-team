import { test, expect } from './support/fixtures';

test.use({ viewport: { width: 375, height: 812 } });

test.describe('mobile viewport', () => {
	for (const path of ['/', '/live', '/groups']) {
		test(`loads ${path} on mobile without console errors`, async ({ page }) => {
			const errors: string[] = [];
			page.on('console', (msg) => {
				if (msg.type() === 'error') errors.push(msg.text());
			});

			await page.goto(path);
			await expect(page).toHaveURL(path);
			expect(errors).toHaveLength(0);
		});
	}

	test('the menu takes focus when opened and gives it back on Escape', async ({ page }) => {
		await page.goto('/');
		const open = page.getByRole('button', { name: 'メニューを開く' });
		await open.click();
		await expect(open).toHaveAttribute('aria-expanded', 'true');
		await expect(page.getByRole('button', { name: 'メニューを閉じる' })).toBeFocused();

		await page.keyboard.press('Escape');
		await expect(open).toHaveAttribute('aria-expanded', 'false');
		await expect(open).toBeFocused();
	});
});
