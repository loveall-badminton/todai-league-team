import { test, expect, type Page } from './support/fixtures';
import { makeTeam, setUpStartedTie } from './support/league';
import { matchEndedHeading, scoreButtons, startGame } from './support/referee';

const TS = Date.now();
const TEAM_A = makeTeam(`Forf-A-${TS}`, `Forf-A-${TS}`);
const TEAM_B = makeTeam(`Forf-B-${TS}`, `Forf-B-${TS}`);
const TIE_CODE = `F-${TS}`;

/** 「棄権」「リタイア」の欄を開き、選手名を含む側のボタンを押して確定する */
async function endMatchFor(page: Page, kind: '棄権' | 'リタイア', playerName: string) {
	await page.getByRole('button', { name: kind, exact: true }).click();
	await page.getByRole('button', { name: new RegExp(`${playerName}.* ${kind}$`) }).click();
	await page
		.getByRole('dialog')
		.getByRole('button', { name: `${kind}を確定する` })
		.click();
	await expect(matchEndedHeading(page)).toBeVisible();
	await expect(scoreButtons(page).first()).toBeDisabled();
}

test.describe.serial('referee forfeit', () => {
	let tieId: string;
	let matchUrls: string[];

	test('setup: two teams submit lineups and the tie starts', async ({ page }) => {
		test.setTimeout(60_000);
		({ tieId, matchUrls } = await setUpStartedTie(page, {
			code: TIE_CODE,
			teamA: TEAM_A,
			teamB: TEAM_B
		}));
	});

	test('forfeits a match', async ({ page }) => {
		await page.goto(matchUrls[0]);
		await startGame(page);

		await endMatchFor(page, '棄権', TEAM_A.players[0].name);
		await expect(page.getByText('棄権により試合が終了しました')).toBeVisible();
	});

	test('retires a match', async ({ page }) => {
		await page.goto(matchUrls[1]);
		await startGame(page);

		await endMatchFor(page, 'リタイア', TEAM_B.players[2].name);
		await expect(page.getByText('リタイアにより試合が終了しました')).toBeVisible();

		// 対戦画面の種目の行にも、棄権・リタイアが出る
		await page.goto(`/ties/${tieId}`);
		await expect(page.locator('tr').filter({ hasText: '女子ダブルス' })).toContainText('棄権');
		await expect(page.locator('tr').filter({ hasText: 'ミックスダブルス' })).toContainText(
			'リタイア'
		);
	});
});
