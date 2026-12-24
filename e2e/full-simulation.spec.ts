import { test, expect, type Page } from './support/fixtures';
import { createAccount, loginInNewContext } from './support/accounts';
import {
	createTeam,
	findTieId,
	importTeams,
	makeTeam,
	startTieWithLineups,
	type TeamSpec
} from './support/league';
import { confirmResult, playMatchToEnd } from './support/referee';
import { expectToast } from './support/ui';

// 6 チームの大会を、予選リーグから決勝・3位決定戦まで画面から通しで行う。
// 時間がかかるので通常の e2e からは外している(pnpm test:e2e:full)。

const TS = Date.now();
const GROUPS = {
	A: ['A1', 'A2', 'A3'].map((key) => makeTeam(`SIM-${key}-${TS}`, `S${key}-${TS}`)),
	B: ['B1', 'B2', 'B3'].map((key) => makeTeam(`SIM-${key}-${TS}`, `S${key}-${TS}`))
};
const ALL_TEAMS = [...GROUPS.A, ...GROUPS.B];
const teamIds = new Map<string, string>();

/** 対戦画面の見出しの下の「A側 vs B側」から、出場する 2 チームを探す */
async function teamsOfTie(page: Page, tieId: string): Promise<TeamSpec[]> {
	await page.goto(`/ties/${tieId}`);
	const description = page.getByText(/ vs /).first();
	await expect(description).toBeVisible();
	const text = (await description.textContent()) ?? '';
	return ALL_TEAMS.filter((team) => text.includes(team.name));
}

/** オーダーを出して対戦を始め、5 種目を side 側の勝ちで終えて、対戦の結果を確定する */
async function playTie(page: Page, tieId: string, side: 0 | 1) {
	const teams = await teamsOfTie(page, tieId);
	expect(teams).toHaveLength(2);
	const matchUrls = await startTieWithLineups(
		page,
		tieId,
		teams.map((team) => ({ team, teamId: teamIds.get(team.name)! }))
	);
	for (const matchUrl of matchUrls) {
		await page.goto(matchUrl);
		await playMatchToEnd(page, side);
		await confirmResult(page, 'Sim Referee');
	}

	await page.goto(`/ties/${tieId}`);
	await page.getByRole('button', { name: '結果を確定' }).click();
	await expect(page.getByRole('button', { name: '結果を確定' })).toHaveCount(0);
}

/** 決勝画面の区分(「準決勝 / 5位決定戦」など)にある対戦の ID */
async function tieIdsInSection(page: Page, label: string, expected: number) {
	await page.goto('/finals');
	const links = page
		.locator('section')
		.filter({ hasText: label })
		.getByRole('link', { name: '詳細', exact: true });
	await expect(links).toHaveCount(expected);
	const hrefs = await links.evaluateAll((els) => els.map((el) => el.getAttribute('href') ?? ''));
	return hrefs.map((href) => href.split('/').pop()!);
}

async function generate(page: Page, tab: string, button: string, message: RegExp) {
	await page.goto('/finals');
	await page.getByRole('tab', { name: tab }).click();
	await expect(page.getByRole('button', { name: button })).toBeEnabled();
	await page.getByRole('button', { name: button }).click();
	await expectToast(page, message);
}

test.use({ video: 'on' });

test.describe.serial('full tournament simulation', () => {
	test('creates six teams in two groups, with players', async ({ page }) => {
		test.setTimeout(120_000);
		for (const [group, teams] of Object.entries(GROUPS)) {
			for (const team of teams) {
				teamIds.set(team.name, await createTeam(page, team.name, `${group}リーグ` as 'Aリーグ'));
			}
		}
		// CSV 取り込みは、同じ名前のチームがあればそこに選手を足す
		await importTeams(page, ALL_TEAMS);
	});

	test('generates the round-robin for both groups', async ({ page }) => {
		for (const group of ['A', 'B']) {
			await page.goto(`/groups/${group}`);
			await page.getByRole('button', { name: '総当たり生成' }).click();
			await expectToast(page, /件の対戦を生成しました/);
		}
	});

	test('plays the group stage', async ({ page }) => {
		test.setTimeout(1_800_000);
		for (const teams of Object.values(GROUPS)) {
			for (let i = 0; i < teams.length; i++) {
				for (let j = i + 1; j < teams.length; j++) {
					await playTie(page, await findTieId(page, teams[i].name, teams[j].name), 0);
				}
			}
		}
	});

	test('generates and plays the semifinals and the 5th place match', async ({ page }) => {
		test.setTimeout(1_800_000);
		await generate(page, '準決勝', '準決勝生成', /件の準決勝を生成しました。/);
		await generate(page, '5位決定戦', '5位決定戦生成', /件の5位決定戦を生成しました。/);

		const [x1, x2, x3] = await tieIdsInSection(page, '準決勝 / 5位決定戦', 3);
		await playTie(page, x1, 0);
		await playTie(page, x2, 1);
		await playTie(page, x3, 0);
	});

	test('generates and plays the final and the 3rd place match', async ({ page }) => {
		test.setTimeout(1_800_000);
		await generate(
			page,
			'決勝・3位決定戦',
			'決勝・3位決定戦生成',
			/件の決勝・3位決定戦を生成しました。/
		);

		for (const tieId of await tieIdsInSection(page, '決勝 / 3位決定戦', 2)) {
			await playTie(page, tieId, 0);
		}
		await page.goto('/finals');
		await page.screenshot({ path: 'test-results/finals-result.png', fullPage: true });
	});

	test('a team account sees the final standings', async ({ page, browser }) => {
		const account = { accountId: `team-a1-${TS}`, password: `TeamA1-${TS}!` };
		await createAccount(page, {
			...account,
			name: `Team A1 ${TS}`,
			type: 'チーム',
			team: GROUPS.A[0].name
		});

		const team = await loginInNewContext(browser, account.accountId, account.password);
		try {
			await team.page.goto('/live/standings');
			await expect(team.page.getByText(GROUPS.A[0].name).first()).toBeVisible();
			await team.page.screenshot({
				path: 'test-results/live-standings-team-view.png',
				fullPage: true
			});
		} finally {
			await team.context.close();
		}
	});
});
