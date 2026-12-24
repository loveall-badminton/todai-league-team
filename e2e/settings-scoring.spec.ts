import { test, expect, type Page } from '@playwright/test';
import { waitForHydration } from './hydration';

/** 得点ルールのフォーム(ルールコードの表示を持つ form)。最後のものは KNOCKOUT_21 */
function lastRuleForm(page: Page) {
	return page
		.locator('form')
		.filter({ has: page.locator('.font-mono') })
		.last();
}

function intervalInput(page: Page) {
	return lastRuleForm(page).locator('label').filter({ hasText: 'インターバル' }).locator('input');
}

async function saveInterval(page: Page, value: string) {
	await intervalInput(page).fill(value);
	await lastRuleForm(page).getByRole('button', { name: '保存' }).click();
	// 保存が終わるとトーストが出る。決まった時間だけ待つと、遅いときに保存前に再読み込みしてしまう
	await expect(page.getByText('得点ルールを保存しました。').first()).toBeVisible({
		timeout: 10_000
	});
}

test.describe('settings scoring rules', () => {
	test('loads settings page with scoring rules', async ({ page }) => {
		await page.goto('/settings');
		await expect(page).toHaveURL(/\/settings/);
		await expect(page.getByText('得点ルール')).toBeVisible();
	});

	test('updates scoring rule numeric field and verifies persistence', async ({ page }) => {
		await page.goto('/settings');
		await waitForHydration(page);
		await expect(lastRuleForm(page)).toBeVisible();
		const original = await intervalInput(page).inputValue();
		const updated = original === '13' ? '12' : '13';

		await saveInterval(page, updated);
		await page.reload();
		await waitForHydration(page);
		await expect(intervalInput(page)).toHaveValue(updated);

		// 元の値に戻す
		await saveInterval(page, original);
		await page.reload();
		await waitForHydration(page);
		await expect(intervalInput(page)).toHaveValue(original);
	});
});
