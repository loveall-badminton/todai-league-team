import { test, expect } from './support/fixtures';
import { makeTeam, rubberRow, setUpStartedTie, tieStatus } from './support/league';
import {
	confirmResult,
	playMatchToEnd,
	scoreRallies,
	scoreUntilGameEnds,
	startGame,
	startGameHeading
} from './support/referee';

// 3 勝で勝敗が決まったあと、残りの種目が手つかずでも対戦が「進行中」のまま
// にならないことの回帰テスト。残りの種目をあとから行えること、行っているあいだは
// 「進行中」に戻ることも確かめる。

const TS = Date.now();
const TEAM_A = makeTeam(`E2E-EarlyDecA-${TS}`, `EDA-${TS}`);
const TEAM_B = makeTeam(`E2E-EarlyDecB-${TS}`, `EDB-${TS}`);

test.describe
	.serial('tie leaves "playing" once decided, and remaining rubbers can still be played', () => {
	let tieId = '';
	let matchUrls: string[] = [];

	test('setup: two teams submit lineups and the tie starts', async ({ page }) => {
		test.setTimeout(60_000);
		({ tieId, matchUrls } = await setUpStartedTie(page, {
			code: `ED-${TS}`,
			teamA: TEAM_A,
			teamB: TEAM_B
		}));
	});

	test('one side wins the first three rubbers and the tie leaves "playing" right away', async ({
		page
	}) => {
		test.setTimeout(180_000);
		for (const matchUrl of matchUrls.slice(0, 3)) {
			await page.goto(matchUrl);
			await playMatchToEnd(page, 0);
			await confirmResult(page);
		}

		await page.goto(`/ties/${tieId}`);
		await expect(tieStatus(page)).toHaveText('結果確認待ち');
		await expect(page.getByRole('button', { name: '結果を確定' })).toBeVisible();
		// 残りの 2 種目は中止されず、予定のまま
		await expect(rubberRow(page, '男子ダブルス2')).toContainText('予定');
		await expect(rubberRow(page, '男子ダブルス1')).toContainText('予定');
	});

	test('playing the 4th rubber flips the tie back to "playing", then back once it ends', async ({
		page
	}) => {
		test.setTimeout(120_000);
		const matchUrl = matchUrls[3];
		await page.goto(matchUrl);
		await startGame(page);
		// ゲームが終わらない程度に数点だけ入れる
		await scoreRallies(page, 1, 3);

		await page.goto(`/ties/${tieId}`);
		await expect(tieStatus(page)).toHaveText('進行中');

		await page.goto(matchUrl);
		await scoreUntilGameEnds(page, 1);
		await expect(startGameHeading(page)).toBeVisible();
		await playMatchToEnd(page, 1);
		await confirmResult(page);

		await page.goto(`/ties/${tieId}`);
		await expect(tieStatus(page)).toHaveText('結果確認待ち');
		await expect(rubberRow(page, '男子ダブルス1')).toContainText('予定');
	});

	test('undoing the service setting of the 5th rubber returns the tie to its result', async ({
		page
	}) => {
		const matchUrl = matchUrls[4];
		await page.goto(matchUrl);
		await startGame(page);

		await page.goto(`/ties/${tieId}`);
		await expect(tieStatus(page)).toHaveText('進行中');

		// サービス設定を取り消すと、種目は開始前に戻る。対戦も進行中のままにならない
		await page.goto(matchUrl);
		const undo = page.getByRole('button', { name: /取り消し/ });
		await expect(undo).toContainText('サービス設定');
		await undo.click();
		await expect(startGameHeading(page)).toBeVisible();

		await page.goto(`/ties/${tieId}`);
		await expect(tieStatus(page)).toHaveText('結果確認待ち');
		await expect(rubberRow(page, '男子ダブルス1')).toContainText('予定');
	});
});
