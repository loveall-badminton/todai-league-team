import { test, expect } from './support/fixtures';
import { createTie, importTeams } from './support/league';
import { choose } from './support/ui';

test.describe.serial('tie extended operations', () => {
	const TS = Date.now();
	const TIE_CODE = `TA-${TS}`;
	const TEAM_A = `E2E-TieTeamA-${TS}`;
	const TEAM_B = `E2E-TieTeamB-${TS}`;
	let tieUrl: string;

	test('setup: a tie between two teams', async ({ page }) => {
		await importTeams(page, [
			{ name: TEAM_A, players: [{ name: `E2E-TiePlayerA-${TS}`, gender: 'unknown' }] },
			{ name: TEAM_B, players: [{ name: `E2E-TiePlayerB-${TS}`, gender: 'unknown' }] }
		]);
		tieUrl = `/ties/${await createTie(page, { code: TIE_CODE, teamA: TEAM_A, teamB: TEAM_B })}`;
	});

	test('shows both teams and their lineup links', async ({ page }) => {
		await page.goto(tieUrl);
		await expect(page.getByText(`${TEAM_A} vs ${TEAM_B}`)).toBeVisible();
		await expect(page.getByRole('link', { name: '入力ページ' })).toHaveCount(2);
	});

	test('edits the venue', async ({ page }) => {
		await page.goto(tieUrl);
		await page.getByRole('button', { name: '編集' }).click();
		await choose(page.getByRole('combobox', { name: /^体育館・コート/ }), '第一体育館');
		await page.getByRole('button', { name: '保存' }).click();
		await expect(page.getByRole('button', { name: '編集' })).toBeVisible();
		await expect(page.locator('dd', { hasText: '第一体育館' })).toBeVisible();

		await page.reload();
		await expect(page.locator('dd', { hasText: '第一体育館' })).toBeVisible();
	});

	test('force-deletes the tie', async ({ page }) => {
		await page.goto(tieUrl);
		await page.getByRole('button', { name: '対戦を削除' }).click();
		const force = page.getByRole('checkbox', { name: '強制削除する' });
		await expect(force).toHaveAttribute('aria-checked', 'false');
		await force.click();
		await expect(force).toHaveAttribute('aria-checked', 'true');
		await page.getByRole('button', { name: '削除する' }).click();

		await expect(page).toHaveURL(/\/ties$/);
		await expect(page.getByText(TIE_CODE)).toHaveCount(0);
	});
});

test('lists newly created ties', async ({ page }) => {
	const TS = Date.now();
	const codes = [`TRO-${TS}`, `TRO-${TS + 1}`];
	for (const code of codes) await createTie(page, { code });

	await page.goto('/ties');
	for (const code of codes) await expect(page.getByText(code)).toBeVisible();
});
