import { test, expect } from './support/fixtures';
import { createTeam, teamLink } from './support/league';
import { expectToast } from './support/ui';

test.describe.serial('group operations', () => {
	const TS = Date.now();
	const TEAMS = {
		A1: `E2E-GrpA1-${TS}`,
		A2: `E2E-GrpA2-${TS}`,
		B1: `E2E-GrpB1-${TS}`,
		B2: `E2E-GrpB2-${TS}`
	};

	test('setup: two teams in each group', async ({ page }) => {
		await createTeam(page, TEAMS.A1, 'Aリーグ');
		await createTeam(page, TEAMS.A2, 'Aリーグ');
		await createTeam(page, TEAMS.B1, 'Bリーグ');
		await createTeam(page, TEAMS.B2, 'Bリーグ');

		await page.goto('/teams');
		for (const name of Object.values(TEAMS)) {
			await expect(teamLink(page, name)).toBeVisible();
		}
	});

	test('shows the groups overview', async ({ page }) => {
		await page.goto('/groups');
		await expect(page.getByText('Aリーグ').first()).toBeVisible();
		await expect(page.getByText('Bリーグ').first()).toBeVisible();
	});

	for (const group of ['A', 'B'] as const) {
		test(`generates the round-robin for group ${group}`, async ({ page }) => {
			await page.goto(`/groups/${group}`);
			await page.getByRole('button', { name: '総当たり生成' }).click();
			await expectToast(page, /件の対戦を生成しました/);

			await page.reload();
			const teams = group === 'A' ? [TEAMS.A1, TEAMS.A2] : [TEAMS.B1, TEAMS.B2];
			for (const name of teams) await expect(page.getByText(name).first()).toBeVisible();
			await expect(page.getByRole('heading', { name: '順位表' })).toBeVisible();
		});
	}

	test('sets a manual rank for a team', async ({ page }) => {
		await page.goto('/groups/A');
		const row = page
			.locator('tr')
			.filter({ hasText: TEAMS.A1 })
			.filter({
				has: page.getByPlaceholder('理由')
			});
		await row.getByRole('spinbutton').fill('1');
		await row.getByPlaceholder('理由').fill('E2E test');
		await row.getByRole('button', { name: '保存' }).click();
		await expect(row.getByText('手動', { exact: true })).toBeVisible();

		await page.reload();
		await expect(
			page.locator('tr').filter({ hasText: TEAMS.A1 }).getByText('手動', { exact: true })
		).toBeVisible();
	});
});
