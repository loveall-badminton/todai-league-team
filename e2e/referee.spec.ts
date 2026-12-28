import { test, expect, waitForHydrationOnLoad } from './support/fixtures';
import { makeTeam, setUpStartedTie } from './support/league';
import {
	confirmResult,
	matchEndedHeading,
	scoreButtons,
	scoreRallies,
	scoreUntilGameEnds,
	startGame,
	startGameHeading,
	waitForScoresSent
} from './support/referee';

test.describe.serial('referee scoring', () => {
	const TS = Date.now();
	const TEAM_A = makeTeam(`E2E-RefA-${TS}`, `E2E-RA-${TS}`);
	const TEAM_B = makeTeam(`E2E-RefB-${TS}`, `E2E-RB-${TS}`);
	const TIE_CODE = `R-${TS}`;
	let tieId: string;
	let matchUrl: string;

	test('setup: two teams submit lineups and the tie starts', async ({ page }) => {
		test.setTimeout(60_000);
		const tie = await setUpStartedTie(page, { code: TIE_CODE, teamA: TEAM_A, teamB: TEAM_B });
		tieId = tie.tieId;
		matchUrl = tie.matchUrls[0];
	});

	test('the score links open the referee view of the first rubber', async ({ page }) => {
		await page.goto(`/ties/${tieId}`);
		await page.getByRole('link', { name: 'スコア入力' }).first().click();
		await expect(page).toHaveURL(matchUrl);
		await expect(page.getByRole('heading', { name: '試合開始' })).toBeVisible();
	});

	test('starts the first game', async ({ page }) => {
		await page.goto(matchUrl);
		await startGame(page);
		await expect(scoreButtons(page)).toHaveCount(2);
	});

	test('keeps the screen on while the match is open', async ({ page }) => {
		// 画面を消さない要求(Screen Wake Lock)を数える。ヘッドレスのブラウザは本物の要求を断ることがあるので差し替える
		await page.addInitScript(() => {
			const w = window as unknown as { wakeLockRequests: number };
			w.wakeLockRequests = 0;
			Object.defineProperty(navigator, 'wakeLock', {
				value: {
					request: async () => {
						w.wakeLockRequests++;
						const sentinel = new EventTarget();
						return Object.assign(sentinel, { release: async () => {} });
					}
				}
			});
		});
		await page.goto(matchUrl);
		await expect(scoreButtons(page).first()).toBeEnabled();
		await expect
			.poll(() =>
				page.evaluate(() => (window as unknown as { wakeLockRequests: number }).wakeLockRequests)
			)
			.toBe(1);
	});

	test('on a phone, a short tap does not score', async ({ browser }) => {
		const context = await browser.newContext({
			storageState: 'e2e/.auth/user.json',
			hasTouch: true,
			isMobile: true,
			viewport: { width: 375, height: 760 }
		});
		const page = waitForHydrationOnLoad(await context.newPage());
		try {
			await page.goto(matchUrl);
			const undo = page.getByRole('button', { name: /取り消し/ });
			const button = scoreButtons(page).first();
			await expect(button).toBeEnabled();

			// 短いタップ: 「長押ししてください」が出るだけで、点は入らない(タップのあとの click でも入らない)
			await button.tap();
			await expect(page.getByText('得点を記録するには長押ししてください')).toBeVisible();
			// 続けてマウスで 1 点入れる。タップで点が入っていたら 2–0 になる
			await button.click();
			await expect(button).toBeEnabled();
			await expect(undo).toContainText('得点 (1–0)');

			// 次のテストのために、入れた 1 点を取り消す
			await undo.click();
			await expect(undo).toContainText('サービス設定');
		} finally {
			await context.close();
		}
	});

	test('records a rally and undoes it', async ({ page }) => {
		await page.goto(matchUrl);
		const undo = page.getByRole('button', { name: /取り消し/ });

		await scoreRallies(page, 0, 1);
		// 取り消しボタンには、最後の操作(「チーム名 得点 (1–0)」など)が出る
		await expect(undo).toContainText('得点 (1–0)');

		await undo.click();
		await expect(undo).toContainText('サービス設定');
		await expect(undo).toBeEnabled();
	});

	test('a point whose answer was lost is sent again and recorded once', async ({ page }) => {
		await page.goto(matchUrl);
		const undo = page.getByRole('button', { name: /取り消し/ });
		await expect(undo).toContainText('サービス設定');

		// 得点はサーバーで記録されるが、その応答が端末に届かない
		let lost = false;
		await page.route('**/_app/remote/**', async (route) => {
			if (lost || route.request().method() !== 'POST') return route.fallback();
			lost = true;
			await route.fetch();
			await route.abort('connectionreset');
		});
		await scoreButtons(page).first().click();

		// 「未送信」と出て、同じ操作として送り直される。二重には記録されない
		await expect(
			page.getByRole('status').filter({ hasText: '未送信の記録があります' })
		).toBeVisible();
		await expect(page.getByRole('status')).toBeHidden();
		await expect(scoreButtons(page).first()).toBeEnabled();
		await expect(undo).toContainText('得点 (1–0)');

		await page.reload();
		await expect(undo).toContainText('得点 (1–0)');

		await undo.click();
		await expect(undo).toContainText('サービス設定');
	});

	test('keeps scoring while offline and sends the points once back online', async ({
		page,
		context
	}) => {
		await page.goto(matchUrl);
		const undo = page.getByRole('button', { name: /取り消し/ });
		const unsent = page.getByRole('status').filter({ hasText: '未送信の記録があります' });
		await expect(undo).toContainText('サービス設定');

		await context.setOffline(true);
		for (let i = 0; i < 3; i++) await scoreButtons(page).first().click();
		// 通信がなくても、点数はその場で進む
		await expect(undo).toContainText('得点 (3–0)');
		await expect(unsent).toContainText('3 件');

		// まだ送っていない点は、端末から消すだけで取り消せる
		await undo.click();
		await expect(undo).toContainText('得点 (2–0)');
		await expect(unsent).toContainText('2 件');

		await context.setOffline(false);
		await waitForScoresSent(page);
		await expect(unsent).toBeHidden();

		await page.reload();
		await expect(undo).toContainText('得点 (2–0)');
		await undo.click();
		await expect(undo).toContainText('得点 (1–0)');
		await undo.click();
		await expect(undo).toContainText('サービス設定');
	});

	test('points not sent yet survive a reload', async ({ page }) => {
		await page.goto(matchUrl);
		const undo = page.getByRole('button', { name: /取り消し/ });
		await expect(undo).toContainText('サービス設定');

		// 得点の送信だけが届かない
		await page.route('**/_app/remote/**', (route) =>
			route.request().method() === 'POST' ? route.abort('internetdisconnected') : route.fallback()
		);
		await scoreButtons(page).nth(1).click();
		await scoreButtons(page).nth(1).click();
		await expect(undo).toContainText('得点 (0–2)');

		// 読み込み直しても、端末に残した点が出る
		await page.reload();
		await expect(undo).toContainText('得点 (0–2)');
		const unsent = page.getByRole('status').filter({ hasText: '未送信の記録があります' });
		await expect(unsent).toContainText('2 件');

		await page.unrouteAll({ behavior: 'wait' });
		await unsent.getByRole('button', { name: '今すぐ再送' }).click();
		await waitForScoresSent(page);

		await page.reload();
		await expect(undo).toContainText('得点 (0–2)');
		await undo.click();
		await expect(undo).toContainText('得点 (0–1)');
		await undo.click();
		await expect(undo).toContainText('サービス設定');
	});

	test('drops the points not sent when another device recorded first', async ({
		page,
		browser
	}) => {
		await page.goto(matchUrl);
		const undo = page.getByRole('button', { name: /取り消し/ });
		await expect(undo).toContainText('サービス設定');

		// この端末の送信は届かないまま、ほかの端末が 1 点記録する
		await page.route('**/_app/remote/**', (route) =>
			route.request().method() === 'POST' ? route.abort('internetdisconnected') : route.fallback()
		);
		await scoreButtons(page).first().click();
		await scoreButtons(page).first().click();
		await expect(undo).toContainText('得点 (2–0)');

		// ほかの端末(端末の保存場所も別)
		const otherDevice = await browser.newContext({ storageState: 'e2e/.auth/user.json' });
		const other = waitForHydrationOnLoad(await otherDevice.newPage());
		await other.goto(matchUrl);
		await scoreRallies(other, 1, 1);
		await otherDevice.close();

		await page.unrouteAll({ behavior: 'wait' });
		await page
			.getByRole('status')
			.filter({ hasText: '未送信の記録があります' })
			.getByRole('button', { name: '今すぐ再送' })
			.click();
		await expect(page.getByText('ほかの端末で先に記録されていました')).toBeVisible();
		await expect(undo).toContainText('得点 (0–1)');
		await waitForScoresSent(page);

		await undo.click();
		await expect(undo).toContainText('サービス設定');
	});

	test('completes a match in two games and confirms the result', async ({ page }) => {
		test.setTimeout(90_000);
		await page.goto(matchUrl);

		await scoreUntilGameEnds(page, 0);
		await expect(page.getByRole('heading', { name: '次ゲーム開始' })).toBeVisible();

		await startGame(page);
		await scoreUntilGameEnds(page, 0);
		await expect(matchEndedHeading(page)).toBeVisible();
		await expect(startGameHeading(page)).toBeHidden();

		// 審判名を保存するまで、勝者の確認はできない
		await expect(page.getByRole('button', { name: '試合結果を確認' })).toBeDisabled();
		await confirmResult(page, '審判 花子');
		await expect(page.getByPlaceholder('審判の名前を入力')).toHaveValue('審判 花子');

		await page.getByRole('button', { name: '確認を取り消す' }).click();
		await expect(page.getByRole('button', { name: '試合結果を確認' })).toBeEnabled();

		// 対戦画面の 1 種目めに、勝った側の選手名とゲームスコアが出る
		await page.goto(`/ties/${tieId}`);
		await expect(page.getByRole('heading', { level: 1 })).toContainText(TIE_CODE);
		await expect(page.locator('tr').filter({ hasText: '女子ダブルス' })).toContainText(
			TEAM_A.players[0].name
		);
	});
});
