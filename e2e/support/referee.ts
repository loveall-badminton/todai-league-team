import { expect, type Page } from '@playwright/test';
import { chooseFirst, expectToast } from './ui';

// 審判画面の操作。得点ボタンは押すたびに、記録が終わって押せるようになるまで待つ。

/** 得点ボタン。並びは画面の左右(エンド)の順 */
export function scoreButtons(page: Page) {
	return page.getByRole('button', { name: '+1', exact: true });
}

/** 試合開始・次ゲーム開始のカードの見出し */
export function startGameHeading(page: Page) {
	return page.getByRole('heading', { name: /^(試合開始|次ゲーム開始)$/ });
}

/** 試合が終わったときに出るカードの見出し */
export function matchEndedHeading(page: Page) {
	return page.getByRole('heading', { name: '試合終了操作' });
}

/** 1st サーバーとレシーバーに先頭の選手を選んで、ゲームを始める */
export async function startGame(page: Page) {
	await expect(startGameHeading(page)).toBeVisible();
	await chooseFirst(page.getByRole('combobox', { name: '1st サーバー' }));
	await chooseFirst(page.getByRole('combobox', { name: '1st レシーバー' }));
	await page.getByRole('button', { name: '開始', exact: true }).click();
	await expect(startGameHeading(page)).toBeHidden();
	await expect(scoreButtons(page).first()).toBeEnabled();
}

/** 端末に貯まった得点がすべてサーバーに記録されるまで待つ */
export async function waitForScoresSent(page: Page) {
	await expect(page.locator('[data-unsent]')).toHaveAttribute('data-unsent', '0');
}

/** 片側に count 点入れる。最後の記録が終わるまで待つ */
export async function scoreRallies(page: Page, side: 0 | 1, count: number) {
	const button = scoreButtons(page).nth(side);
	for (let i = 0; i < count; i++) {
		await expect(button).toBeEnabled();
		await button.click();
	}
	await waitForScoresSent(page);
}

/** ゲームが終わる(次ゲーム開始か試合終了になる)まで、片側に点を入れ続ける */
export async function scoreUntilGameEnds(page: Page, side: 0 | 1, maxRallies = 60) {
	const button = scoreButtons(page).nth(side);
	const enabledButton = button.and(page.locator(':enabled'));
	const gameEnded = startGameHeading(page).or(matchEndedHeading(page));
	for (let i = 0; i < maxRallies; i++) {
		await expect(enabledButton.or(gameEnded).first()).toBeVisible();
		if (await gameEnded.isVisible()) return waitForScoresSent(page);
		await button.click();
	}
	throw new Error(`${maxRallies} 点入れてもゲームが終わらなかった`);
}

/** 片側がすべてのゲームを取って、試合を終わらせる */
export async function playMatchToEnd(page: Page, side: 0 | 1) {
	for (let game = 0; game < 3; game++) {
		if (await matchEndedHeading(page).isVisible()) break;
		await startGame(page);
		await scoreUntilGameEnds(page, side);
	}
	await expect(matchEndedHeading(page)).toBeVisible();
}

/** 審判名を保存して、勝者の確認を記録する */
export async function confirmResult(page: Page, refereeName = 'E2E 審判') {
	await page.getByPlaceholder('審判の名前を入力').fill(refereeName);
	await page.getByRole('button', { name: '保存', exact: true }).click();
	await expectToast(page, '審判名を保存しました');
	await page.getByRole('button', { name: '試合結果を確認' }).click();
	await expect(page.getByRole('button', { name: '確認を取り消す' })).toBeVisible();
}
