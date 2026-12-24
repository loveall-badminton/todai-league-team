import { test, expect } from './support/fixtures';
import { makeTeam, rubberRow, setUpStartedTie } from './support/league';
import { expectToast } from './support/ui';

// システムが止まっていた間に紙のスコアシートで終えた試合の結果を、復旧後に対戦画面から入力する。
// 入力した結果は通常の試合と同じく運営承認で確定でき、審判画面のイベントログにも残る。

const TS = Date.now();
const TEAM_A = makeTeam(`E2E-PaperA-${TS}`, `PA-${TS}`);
const TEAM_B = makeTeam(`E2E-PaperB-${TS}`, `PB-${TS}`);

test.describe.serial('entering a result played on paper', () => {
	let tieId = '';
	let matchUrls: string[] = [];

	test('setup: two teams submit lineups and the tie starts', async ({ page }) => {
		test.setTimeout(60_000);
		({ tieId, matchUrls } = await setUpStartedTie(page, {
			code: `PR-${TS}`,
			teamA: TEAM_A,
			teamB: TEAM_B
		}));
	});

	test('the game scores from the paper scoresheet finish the match, then it can be confirmed', async ({
		page
	}) => {
		await page.goto(`/ties/${tieId}`);
		const row = rubberRow(page, '女子ダブルス');
		await row.getByRole('button', { name: '紙の結果を入力' }).click();
		const dialog = page.getByRole('dialog', { name: '女子ダブルス の結果を入力' });
		const score = (game: number, team: string) =>
			dialog.getByRole('spinbutton', { name: `第${game}ゲーム ${team}` });

		// 予選は15点制。15-14 で終わるゲームはないので断られ、何も記録されない
		await score(1, TEAM_A.name).fill('15');
		await score(1, TEAM_B.name).fill('14');
		await dialog.getByRole('textbox', { name: '審判名' }).fill('E2E 紙審判');
		await dialog.getByRole('button', { name: '入力する' }).click();
		await expectToast(page, /第1ゲームの 15-14 は、終わったゲームのスコアになっていません/);
		await expect(row).toContainText('予定');

		await score(1, TEAM_B.name).fill('10');
		await score(2, TEAM_A.name).fill('16');
		await score(2, TEAM_B.name).fill('14');
		await dialog.getByRole('button', { name: '入力する' }).click();
		await expectToast(page, '女子ダブルス の結果を入力しました');
		await expect(dialog).toBeHidden();

		await expect(row).toContainText('結果確認待ち');
		await expect(row).toContainText('E2E 紙審判');
		await expect(row.getByRole('button', { name: '紙の結果を入力' })).toHaveCount(0);

		// 紙のスコアシートの署名を勝者確認として扱うので、そのまま運営承認できる
		await row.getByRole('button', { name: '運営承認' }).click();
		await page.getByRole('dialog').getByRole('button', { name: '運営承認する' }).click();
		await expect(row).toContainText('確定');
	});

	test('the referee screen shows the paper result in the event log', async ({ page }) => {
		await page.goto(matchUrls[0]);
		await expect(page.getByText('紙の結果を入力')).toBeVisible();
	});
});
