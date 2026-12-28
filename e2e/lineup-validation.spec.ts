import { test, expect } from './support/fixtures';
import { createTie, importTeams, lineupRubber } from './support/league';

const TS = Date.now();
const TEAM_A = `E2E-ValA-${TS}`;
const TEAM_B = `E2E-ValB-${TS}`;
const MALE = `VM-Taro-${TS}`;
const FEMALE = `VF-Hanako-${TS}`;

// オーダー入力の選択肢は、種目に出られる性別の選手だけになる
test.describe.serial('lineup gender validation', () => {
	let lineupUrl: string;

	test('setup: a team with one male and one female player, and a tie', async ({ page }) => {
		const teamIds = await importTeams(page, [
			{
				name: TEAM_A,
				players: [
					{ name: MALE, gender: 'male' },
					{ name: FEMALE, gender: 'female' }
				]
			},
			{ name: TEAM_B, players: [{ name: `VB-${TS}`, gender: 'male' }] }
		]);
		const tieId = await createTie(page, { code: `V-${TS}`, teamA: TEAM_A, teamB: TEAM_B });
		lineupUrl = `/ties/${tieId}/lineups/${teamIds.get(TEAM_A)}`;
	});

	for (const { rubber, shown, hidden } of [
		{ rubber: '男子ダブルス1', shown: MALE, hidden: FEMALE },
		{ rubber: '女子ダブルス', shown: FEMALE, hidden: MALE }
	]) {
		test(`${rubber} offers only eligible players`, async ({ page }) => {
			await page.goto(lineupUrl);
			await lineupRubber(page, rubber).getByRole('combobox').first().click();

			const options = page.getByRole('option');
			await expect(options.filter({ hasText: shown })).toHaveCount(1);
			await expect(options.filter({ hasText: hidden })).toHaveCount(0);
		});
	}
});
