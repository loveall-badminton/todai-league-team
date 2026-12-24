import { test, expect } from '@playwright/test';
import { waitForHydration } from './hydration';

test.describe('settings extended', () => {
	test('loads settings with scoring rules', async ({ page }) => {
		await page.goto('/settings');
		await expect(page).toHaveURL(/\/settings/);
		await expect(page.getByText('得点ルール')).toBeVisible();
	});

	test('updates scoring rule name', async ({ page }) => {
		await page.goto('/settings');
		await waitForHydration(page);
		const updatedName = `E2E-Rule-${Date.now()}`;
		const ruleForm = page
			.locator('form')
			.filter({ has: page.locator('.font-mono') })
			.first();

		await ruleForm.locator('input[name^="name/"]').fill(updatedName);
		await ruleForm.getByRole('button', { name: '保存' }).click();
		// 保存が終わるとトーストが出る。決まった時間だけ待つと、遅いときに保存前に再読み込みしてしまう
		await expect(page.getByText('得点ルールを保存しました。').first()).toBeVisible({
			timeout: 10_000
		});
		await page.reload();

		await expect(page.locator('input[name^="name/"]').first()).toHaveValue(updatedName);
	});

	test('changes lineup reveal policy', async ({ page }) => {
		await page.goto('/settings');
		await waitForHydration(page);
		await expect(page).toHaveURL(/\/settings/);

		const saveBtn = page.locator('button[type="submit"]').filter({ hasText: '保存' }).first();
		const saved = page.getByText('設定を保存しました。').first();

		await page
			.locator('button[data-select-trigger]')
			.filter({ hasText: '試合開始時に公開' })
			.click();
		await page.getByRole('option', { name: '手動' }).click();
		await saveBtn.click();
		await expect(saved).toBeVisible({ timeout: 10_000 });
		await page.reload();
		await waitForHydration(page);

		await expect(page.getByText('手動').first()).toBeVisible();

		// 元に戻す
		await page.locator('button[data-select-trigger]').filter({ hasText: '手動' }).click();
		await page.getByRole('option', { name: '試合開始時に公開' }).click();
		await saveBtn.click();
		await expect(saved).toBeVisible({ timeout: 10_000 });
	});
});
