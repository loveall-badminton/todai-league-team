import { test, expect } from './support/fixtures';
import { accountRow, createAccount } from './support/accounts';
import { importTeams } from './support/league';
import { choose, expectToast } from './support/ui';

test.describe.serial('extended account management', () => {
	const TS = Date.now();
	const ADMIN_ID = `e2e-admin-${TS}`;
	const ADMIN_NAME = `E2E-Admin-${TS}`;
	const TEAM_ACCOUNT_ID = `e2e-teamacct-${TS}`;
	const TEAM_NAME = `e2e-acctteam-${TS}`;
	const PASSWORD = 'TestPass123';

	test('shows the team select only when the account type is team', async ({ page }) => {
		await page.goto('/settings/accounts');
		const form = page.locator('form').filter({ has: page.getByRole('button', { name: '発行' }) });
		const type = form.getByRole('combobox', { name: '種別' });
		const team = form.getByRole('combobox', { name: 'チーム', exact: true });

		await expect(team).toHaveCount(0);
		await choose(type, 'チーム');
		await expect(team).toBeVisible();
		await choose(type, '運営');
		await expect(team).toHaveCount(0);
		await choose(type, '一般参加者');
		await expect(team).toHaveCount(0);
	});

	test('creates an admin account', async ({ page }) => {
		await createAccount(page, {
			accountId: ADMIN_ID,
			name: ADMIN_NAME,
			password: PASSWORD,
			type: '運営'
		});
		await expect(accountRow(page, ADMIN_ID)).toContainText(ADMIN_NAME);
		await expect(accountRow(page, ADMIN_ID)).toContainText('運営');
	});

	test('creates a team account', async ({ page }) => {
		await importTeams(page, [
			{ name: TEAM_NAME, players: [{ name: `P-${TS}`, gender: 'unknown' }] }
		]);
		await createAccount(page, {
			accountId: TEAM_ACCOUNT_ID,
			name: `E2E-TeamAcct-${TS}`,
			password: PASSWORD,
			type: 'チーム',
			team: TEAM_NAME
		});
		await expect(accountRow(page, TEAM_ACCOUNT_ID)).toContainText(TEAM_NAME);
	});

	test('edits the account display name', async ({ page }) => {
		const updatedName = `${ADMIN_NAME}-改`;
		await page.goto('/settings/accounts');
		await accountRow(page, ADMIN_ID).getByRole('button', { name: '編集' }).click();
		const dialog = page.getByRole('dialog');
		await dialog.locator('input[name^="name/"]').fill(updatedName);
		await dialog.getByRole('button', { name: '保存' }).click();
		await expectToast(page, 'アカウントを更新しました。');

		await page.reload();
		await expect(accountRow(page, ADMIN_ID)).toContainText(updatedName);
	});

	for (const [label, accountId] of [
		['team', TEAM_ACCOUNT_ID],
		['admin', ADMIN_ID]
	] as const) {
		test(`deletes the ${label} account`, async ({ page }) => {
			await page.goto('/settings/accounts');
			await accountRow(page, accountId).getByRole('button', { name: '削除' }).click();
			await page.getByRole('button', { name: '削除する' }).click();
			await expectToast(page, 'アカウントを削除しました');
			await expect(accountRow(page, accountId)).toHaveCount(0);
		});
	}
});
