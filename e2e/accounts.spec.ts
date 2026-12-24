import { test, expect } from './support/fixtures';
import { accountRow, createAccount } from './support/accounts';
import { expectToast } from './support/ui';

test.describe.serial('account management', () => {
	const TS = Date.now();
	const ACCOUNT_ID = `e2e-test-${TS}`;
	const ACCOUNT_NAME = `E2E-User-${TS}`;
	const UPDATED_NAME = `${ACCOUNT_NAME}-改`;

	test('creates a participant account', async ({ page }) => {
		await createAccount(page, {
			accountId: ACCOUNT_ID,
			name: ACCOUNT_NAME,
			password: 'TestPass123'
		});
		await expect(accountRow(page, ACCOUNT_ID)).toContainText(ACCOUNT_NAME);
	});

	test('edits the account name', async ({ page }) => {
		await page.goto('/settings/accounts');
		await accountRow(page, ACCOUNT_ID).getByRole('button', { name: '編集' }).click();
		const dialog = page.getByRole('dialog');
		await dialog.locator('input[name^="name/"]').fill(UPDATED_NAME);
		await dialog.getByRole('button', { name: '保存' }).click();
		await expectToast(page, 'アカウントを更新しました。');
		await page.keyboard.press('Escape');
		await expect(dialog).toBeHidden();

		await expect(accountRow(page, ACCOUNT_ID)).toContainText(UPDATED_NAME);
		await page.reload();
		await expect(accountRow(page, ACCOUNT_ID)).toContainText(UPDATED_NAME);
	});

	test('deletes the account', async ({ page }) => {
		await page.goto('/settings/accounts');
		await accountRow(page, ACCOUNT_ID).getByRole('button', { name: '削除' }).click();
		await page.getByRole('button', { name: '削除する' }).click();
		await expectToast(page, 'アカウントを削除しました');
		await expect(accountRow(page, ACCOUNT_ID)).toHaveCount(0);
	});
});
