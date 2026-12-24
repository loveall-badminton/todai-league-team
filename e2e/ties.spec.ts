import { test, expect } from './support/fixtures';

test.describe('tie creation flow', () => {
	test.beforeEach(async ({ page }) => {
		await page.goto('/ties');
	});

	test('opens the create dialog from "新規作成"', async ({ page }) => {
		await page.getByRole('button', { name: '新規作成' }).click();
		const dialog = page.getByRole('dialog', { name: '対戦を作成' });
		await expect(dialog.getByRole('textbox', { name: 'コード' })).toBeVisible();
		await expect(dialog.getByRole('button', { name: '作成', exact: true })).toBeVisible();
	});

	test('closes the dialog with the cancel button', async ({ page }) => {
		await page.getByRole('button', { name: '新規作成' }).click();
		const dialog = page.getByRole('dialog', { name: '対戦を作成' });
		await dialog.getByRole('button', { name: 'キャンセル' }).click();
		await expect(dialog).toBeHidden();
	});

	test('closes the dialog with the close button', async ({ page }) => {
		await page.getByRole('button', { name: '新規作成' }).click();
		const dialog = page.getByRole('dialog', { name: '対戦を作成' });
		await dialog.getByRole('button', { name: '閉じる' }).click();
		await expect(dialog).toBeHidden();
	});

	test('creates a tie without teams and opens its page', async ({ page }) => {
		const code = `T-${Date.now()}`;
		await page.getByRole('button', { name: '新規作成' }).click();
		const dialog = page.getByRole('dialog', { name: '対戦を作成' });
		await dialog.getByRole('textbox', { name: 'コード' }).fill(code);
		await dialog.getByRole('button', { name: '作成', exact: true }).click();

		await expect(page).toHaveURL(/\/ties\/[a-zA-Z0-9-]+$/);
		await expect(page.getByRole('heading', { level: 1 })).toContainText(code);
	});
});
