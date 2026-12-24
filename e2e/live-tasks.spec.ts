import { test, expect } from './support/fixtures';
import { createAccount, loginInNewContext } from './support/accounts';
import { createTie, importTeams } from './support/league';

const TS = Date.now();
const TEAM_NAME = `Task-T-${TS}`;
const TEAM2_NAME = `Task-T2-${TS}`;
const ACCOUNT_ID = `task-${TS}`;
const ACCOUNT_PW = 'TaskPass789';

test.describe.serial('team tasks dashboard', () => {
	test('setup: two teams, a tie and a team account', async ({ page }) => {
		await importTeams(page, [
			{ name: TEAM_NAME, players: [{ name: `Task-P-${TS}`, gender: 'unknown' }] },
			{ name: TEAM2_NAME, players: [{ name: `Task-P2-${TS}`, gender: 'unknown' }] }
		]);
		await createTie(page, { code: `TK-${TS}`, teamA: TEAM_NAME, teamB: TEAM2_NAME });
		await createAccount(page, {
			accountId: ACCOUNT_ID,
			name: `Task-Acct-${TS}`,
			password: ACCOUNT_PW,
			type: 'チーム',
			team: TEAM_NAME
		});
	});

	test('team account can log in and view the tasks dashboard', async ({ browser }) => {
		const { context, page } = await loginInNewContext(browser, ACCOUNT_ID, ACCOUNT_PW);
		try {
			await page.goto('/live/tasks');
			await expect(page).toHaveURL(/\/live\/tasks/);
			await expect(page.getByText(TEAM_NAME).first()).toBeVisible();
		} finally {
			await context.close();
		}
	});

	test('team account cannot access admin pages', async ({ browser }) => {
		const { context, page } = await loginInNewContext(browser, ACCOUNT_ID, ACCOUNT_PW);
		try {
			await page.goto('/settings');
			await expect(page.getByText('運営アカウントでログインしてください')).toBeVisible();
		} finally {
			await context.close();
		}
	});
});
