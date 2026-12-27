import { test, expect } from './support/fixtures';

const DARK_PAGE = 'oklch(0.155 0.004 286)';
const LIGHT_PAGE = 'oklch(0.985 0 none)';

function pageBackground(page: import('@playwright/test').Page) {
	return page.evaluate(() => getComputedStyle(document.body).backgroundColor);
}

test.describe('画面の明るさ', () => {
	test('選んだ明るさを覚えていて、読み込み直しても変わらない', async ({ page }) => {
		await page.emulateMedia({ colorScheme: 'light' });
		await page.goto('/');
		const switcher = page.getByRole('radiogroup', { name: '画面の明るさ' });

		await switcher.getByRole('radio', { name: 'ダーク' }).click();
		await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
		await expect(switcher.getByRole('radio', { name: 'ダーク' })).toHaveAttribute(
			'aria-checked',
			'true'
		);
		expect(await pageBackground(page)).toBe(DARK_PAGE);

		await page.reload();
		await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
		await expect(switcher.getByRole('radio', { name: 'ダーク' })).toHaveAttribute(
			'aria-checked',
			'true'
		);

		await switcher.getByRole('radio', { name: 'ライト' }).click();
		await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
		expect(await pageBackground(page)).toBe(LIGHT_PAGE);
	});

	test('端末に合わせるときは、端末の設定に従う', async ({ page }) => {
		await page.emulateMedia({ colorScheme: 'dark' });
		await page.goto('/');
		const switcher = page.getByRole('radiogroup', { name: '画面の明るさ' });

		await expect(switcher.getByRole('radio', { name: '端末に合わせる' })).toHaveAttribute(
			'aria-checked',
			'true'
		);
		await expect(page.locator('html')).not.toHaveAttribute('data-theme');
		expect(await pageBackground(page)).toBe(DARK_PAGE);

		await page.emulateMedia({ colorScheme: 'light' });
		await expect.poll(() => pageBackground(page)).toBe(LIGHT_PAGE);
	});
});
