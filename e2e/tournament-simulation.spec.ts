import { test, expect } from './support/fixtures';
import {
	createTeam,
	findTieId,
	importTeams,
	makeTeam,
	startTieWithLineups,
	type TeamSpec
} from './support/league';
import { startGameHeading } from './support/referee';
import { expectToast } from './support/ui';

const TS = Date.now();
const TEAMS = {
	A1: makeTeam(`SIM-A1-${TS}`, `SIM-A1-${TS}`),
	A2: makeTeam(`SIM-A2-${TS}`, `SIM-A2-${TS}`),
	B1: makeTeam(`SIM-B1-${TS}`, `SIM-B1-${TS}`),
	B2: makeTeam(`SIM-B2-${TS}`, `SIM-B2-${TS}`)
};

// 予選リーグを作って総当たりを生成し、各リーグの対戦を始め、準決勝を生成するまで通す
test.describe.serial('tournament simulation', () => {
	const teamIds = new Map<string, string>();

	test('setup: four teams in two groups, with players', async ({ page }) => {
		test.setTimeout(60_000);
		for (const [key, team] of Object.entries(TEAMS)) {
			teamIds.set(
				team.name,
				await createTeam(page, team.name, key.startsWith('A') ? 'Aリーグ' : 'Bリーグ')
			);
		}
		// CSV 取り込みは、同じ名前のチームがあればそこに選手を足す
		await importTeams(page, Object.values(TEAMS));
	});

	test('generates the round-robin for both groups', async ({ page }) => {
		for (const group of ['A', 'B']) {
			await page.goto(`/groups/${group}`);
			await page.getByRole('button', { name: '総当たり生成' }).click();
			await expectToast(page, /件の対戦を生成しました/);
		}
	});

	// テスト名に TS(実行ごとに変わる)を入れると、ワーカーがテストを見つけられなくなる
	for (const [group, x, y] of [
		['A', TEAMS.A1, TEAMS.A2],
		['B', TEAMS.B1, TEAMS.B2]
	] as [string, TeamSpec, TeamSpec][]) {
		test(`starts a group ${group} tie and opens its referee view`, async ({ page }) => {
			test.setTimeout(90_000);
			const tieId = await findTieId(page, x.name, y.name);
			const matchUrls = await startTieWithLineups(
				page,
				tieId,
				[x, y].map((team) => ({ team, teamId: teamIds.get(team.name)! }))
			);

			await page.goto(matchUrls[0]);
			await expect(startGameHeading(page)).toBeVisible();
		});
	}

	test('shows the standings and the finals page', async ({ page }) => {
		for (const [group, team] of [
			['A', TEAMS.A1],
			['B', TEAMS.B1]
		] as const) {
			await page.goto(`/groups/${group}`);
			await expect(page.getByRole('heading', { name: '順位表' })).toBeVisible();
			await expect(page.getByText(team.name).first()).toBeVisible();
		}

		await page.goto('/finals');
		await expect(page.getByRole('heading', { name: '決勝トーナメント' })).toBeVisible();
	});

	test('generates the semifinals from the standings', async ({ page }) => {
		await page.goto('/finals');
		const generate = page.getByRole('button', { name: '準決勝生成' });
		await expect(generate).toBeEnabled();
		await generate.click();
		await expectToast(page, /件の準決勝を生成しました。/);

		await page.reload();
		await expect(page.getByText(/X-1|X-2/).first()).toBeVisible();
	});
});
