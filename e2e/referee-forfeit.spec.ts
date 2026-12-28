import { test, expect, type Page } from './support/fixtures';
import { makeTeam, setUpStartedTie } from './support/league';
import { matchEndedHeading, scoreButtons, scoreRallies, startGame } from './support/referee';

const TS = Date.now();
const TEAM_A = makeTeam(`Forf-A-${TS}`, `Forf-A-${TS}`);
const TEAM_B = makeTeam(`Forf-B-${TS}`, `Forf-B-${TS}`);
const TIE_CODE = `F-${TS}`;

/** 審判画面の折りたたみ欄(<details>)の見出し。<summary> には button の役割がない */
function collapsibleTitle(page: Page, title: string) {
	return page.locator('summary').filter({ hasText: new RegExp(`^\\s*${title}\\s*$`) });
}

/** 「棄権」「リタイア」の欄を開き、選手名を含む側のボタンを押して確定する */
async function endMatchFor(page: Page, kind: '棄権' | 'リタイア', playerName: string) {
	await collapsibleTitle(page, kind).click();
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

	test('before the start, shows only the start card and lets a side forfeit', async ({ page }) => {
		await page.goto(matchUrls[3]);
		await expect(page.getByRole('heading', { name: '試合開始' })).toBeVisible();
		// 開始前は得点ボタンも、試合中にしか使えないレット・リタイアも出さない
		await expect(scoreButtons(page)).toHaveCount(0);
		await expect(collapsibleTitle(page, 'レット')).toHaveCount(0);
		await expect(collapsibleTitle(page, 'リタイア')).toHaveCount(0);

		// 4 番目の種目(男子ダブルス2)には players[6] と players[7] が出る
		await endMatchFor(page, '棄権', TEAM_A.players[6].name);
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

	test('undoing a retirement removes only the retirement, not the point before it', async ({
		page
	}) => {
		await page.goto(matchUrls[2]);
		await startGame(page);
		await scoreRallies(page, 0, 1);

		await endMatchFor(page, 'リタイア', TEAM_B.players[4].name);
		const undo = page.getByRole('button', { name: /取り消し/ });
		await expect(undo).toContainText('リタイア');

		await undo.click();
		await expect(matchEndedHeading(page)).toBeHidden();
		await expect(scoreButtons(page).first()).toBeEnabled();
		// 直前の 1 点は残っている
		await expect(undo).toContainText('得点 (1–0)');
	});
});
