import { test, expect } from './support/fixtures';
import { teamLink } from './support/league';
import { expectToast } from './support/ui';

test.describe.serial('team management', () => {
	const TS = Date.now();
	const TEAM_NAME = `E2E-Team-${TS}`;
	const PLAYER_NAME = `E2E-Player-${TS}`;
	let teamUrl: string;

	test('creates a team and opens its page', async ({ page }) => {
		await page.goto('/teams');
		await page.getByRole('button', { name: '+ 追加' }).click();
		await page.getByRole('textbox', { name: 'チーム名' }).fill(TEAM_NAME);
		await page.getByRole('button', { name: '追加', exact: true }).click();
		await expect(page).toHaveURL(/\/teams\/[a-zA-Z0-9-]+$/);
		await expect(page.getByRole('heading', { level: 1 })).toContainText(TEAM_NAME);
		teamUrl = page.url();
	});

	test('adds a player to the team', async ({ page }) => {
		await page.goto(teamUrl);
		const form = page.locator('form').filter({ hasText: '氏名' });
		await form.getByRole('textbox', { name: '氏名' }).fill(PLAYER_NAME);
		await form.getByRole('button', { name: '追加', exact: true }).click();
		await expectToast(page, '選手を追加しました');
		await expect(page.getByText(PLAYER_NAME)).toBeVisible();

		await page.reload();
		await expect(page.getByText(PLAYER_NAME)).toBeVisible();
	});

	test('bulk creates players on the team', async ({ page }) => {
		const names = [`E2E-Bulk1-${TS}`, `E2E-Bulk2-${TS}`];
		await page.goto(teamUrl);
		await page.getByRole('tab', { name: '一括登録' }).click();
		await page.getByRole('textbox', { name: '選手名（1行に1人）' }).fill(names.join('\n'));
		await page.getByRole('button', { name: '一括登録' }).click();
		await expectToast(page, '2名の選手を追加しました');
		for (const name of names) await expect(page.getByText(name)).toBeVisible();
	});

	test('updates the team name', async ({ page }) => {
		const updatedName = `${TEAM_NAME}-改`;
		await page.goto(teamUrl);
		const form = page.locator('form').filter({ hasText: 'チーム名' });
		await form.getByRole('textbox', { name: 'チーム名' }).fill(updatedName);
		await form.getByRole('button', { name: '保存' }).click();
		await expectToast(page, 'チームを更新しました');

		await page.reload();
		await expect(page.getByRole('heading', { level: 1 })).toContainText(updatedName);
	});

	test('deletes the team', async ({ page }) => {
		await page.goto(teamUrl);
		await page.getByRole('button', { name: 'チームを削除' }).click();
		await page.getByRole('button', { name: '削除する' }).click();
		await expect(page).toHaveURL(/\/teams$/);
		await expect(teamLink(page, TEAM_NAME)).toHaveCount(0);
	});
});
