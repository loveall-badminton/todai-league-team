import { test, expect } from '@playwright/test';
import { waitForHydration } from './hydration';

const TEST_EVENT_NAME = `E2Eテスト大会${Date.now()}`;

test.describe('settings page', () => {
	test('loads settings page with form', async ({ page }) => {
		await page.goto('/settings');
		await expect(page).toHaveURL(/\/settings/);
		await expect(page.locator('input[name^="eventName/"]')).toBeVisible();
	});

	test('updates league event name', async ({ page }) => {
		await page.goto('/settings');
		// hydration 前に入力すると、hydration で初期値に戻される
		await waitForHydration(page);

		await page.locator('input[name^="eventName/"]').fill(TEST_EVENT_NAME);

		const leagueFormSubmit = page
			.locator('form')
			.filter({ has: page.locator('input[name^="eventName/"]') })
			.getByRole('button', { name: '保存' });
		await leagueFormSubmit.click();
		await expect(page.getByText('設定を保存しました。').first()).toBeVisible({ timeout: 10_000 });

		await page.reload();
		await expect(page.locator('input[name^="eventName/"]')).toHaveValue(TEST_EVENT_NAME);
	});
});
