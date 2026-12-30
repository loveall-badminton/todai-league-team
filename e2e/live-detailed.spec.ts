import { test, expect, waitForHydrationOnLoad, type Page } from './support/fixtures';
import { makeTeam, setUpStartedTie } from './support/league';
import { playMatchToEnd, scoreRallies, scoreUntilGameEnds, startGame } from './support/referee';

const TS = Date.now();
const TEAM_A = makeTeam(`Live-A-${TS}`, `Live-A-${TS}`);
const TEAM_B = makeTeam(`Live-B-${TS}`, `Live-B-${TS}`);
const TIE_CODE = `L-${TS}`;

/** 進行中の種目(最初の種目、女子ダブルス)の行。押すとスコア推移グラフが開く */
function playingRow(page: Page) {
	return page.getByRole('button', { name: /女子ダブルス/ });
}

/** グラフ上部のスコア(得点推移から作る) */
function chartScore(page: Page) {
	return page.getByLabel('スコア推移の得点');
}

function chart(page: Page) {
	return page.locator('svg[role="img"]');
}

test.describe.serial('live page with real data', () => {
	let tieId: string;
	let refereeUrl: string;

	/** 別のタブで審判画面を開いて 1 点入れる */
	async function scoreOnePointElsewhere(page: Page) {
		const referee = waitForHydrationOnLoad(await page.context().newPage());
		await referee.goto(refereeUrl);
		await scoreRallies(referee, 0, 1);
		await referee.close();
	}

	test('setup: start a tie and score a few points in the first rubber', async ({ page }) => {
		test.setTimeout(60_000);
		({
			tieId,
			matchUrls: [refereeUrl]
		} = await setUpStartedTie(page, { code: TIE_CODE, teamA: TEAM_A, teamB: TEAM_B }));

		await page.goto(refereeUrl);
		await startGame(page);
		await scoreRallies(page, 0, 5);
	});

	test('live tie page shows the score progression chart for the playing rubber', async ({
		page
	}) => {
		await page.goto(`/live/ties/${tieId}`);
		// 開くと、スコア推移グラフを遅延読み込みして描画する
		await playingRow(page).click();
		await expect(chart(page)).toBeVisible();
	});

	test('score progression chart catches up with points scored while it was closed', async ({
		page
	}) => {
		await page.goto(`/live/ties/${tieId}`);
		await playingRow(page).click();
		await expect(chart(page)).toBeVisible();
		const before = await chartScore(page).innerText();
		await playingRow(page).click();

		await scoreOnePointElsewhere(page);

		// 開き直したら、グラフも新しい得点まで進んでいること。以前は SvelteKit のクエリキャッシュが
		// 最初に取った推移を返し、行の得点だけ進んでグラフが止まることがあった
		await playingRow(page).click();
		await expect(chartScore(page)).not.toHaveText(before);
	});

	test('referee points reach an open live page over the WebSocket', async ({ page }) => {
		await page.goto(`/live/ties/${tieId}`);
		// /parties/live-board/* につながると、RealtimeSync の表示が「ライブ更新」になる
		await expect(page.getByText('ライブ更新').first()).toBeVisible({ timeout: 15_000 });

		await playingRow(page).click();
		await expect(chart(page)).toBeVisible();
		const rowBefore = await playingRow(page).innerText();
		const chartBefore = await chartScore(page).innerText();

		await scoreOnePointElsewhere(page);

		// 開き直しも再読み込みもせずに、行とグラフが進むこと(リアルタイム用 Worker の LiveBoard 経由)
		await expect(playingRow(page)).not.toHaveText(rowBefore);
		await expect(chartScore(page)).not.toHaveText(chartBefore);
		// 変わった得点は一瞬光る(背景色のアニメーション)
		await expect
			.poll(() =>
				page.evaluate(() =>
					document
						.getAnimations()
						.some((a) =>
							(a.effect as KeyframeEffect | null)
								?.getKeyframes()
								.some((k) => 'backgroundColor' in k)
						)
				)
			)
			.toBe(true);
	});

	test('a rubber that ends throws confetti on an open live page', async ({ page }) => {
		test.setTimeout(90_000);
		const errors: string[] = [];
		page.on('console', (msg) => {
			if (msg.type() === 'error') errors.push(msg.text());
		});
		await page.goto(`/live/ties/${tieId}`);
		await expect(page.getByText('ライブ更新').first()).toBeVisible({ timeout: 15_000 });
		// 開いたときにもう終わっている種目には出さない。紙吹雪の canvas はまだない
		await expect(page.locator('body > canvas')).toHaveCount(0);

		const referee = waitForHydrationOnLoad(await page.context().newPage());
		await referee.goto(refereeUrl);
		await scoreUntilGameEnds(referee, 0);
		await playMatchToEnd(referee, 0);
		await referee.close();

		// 勝った側から紙吹雪を描く canvas が出る。CSP に止められていないこと(Worker を使わない)
		await expect(page.locator('body > canvas')).toHaveCount(1);
		expect(errors).toHaveLength(0);
	});

	test('the live WebSocket refuses visitors without a session', async ({ browser }) => {
		const anon = await browser.newContext({ storageState: { cookies: [], origins: [] } });
		const res = await anon.request.get('/parties/live-board/live-board', {
			headers: {
				upgrade: 'websocket',
				connection: 'Upgrade',
				'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==',
				'sec-websocket-version': '13'
			},
			maxRedirects: 0
		});
		expect(res.status()).toBe(401);
		await anon.close();
	});

	test('live page loads without console errors with real data', async ({ page }) => {
		const errors: string[] = [];
		page.on('console', (msg) => {
			if (msg.type() === 'error') errors.push(msg.text());
		});

		await page.goto('/live');
		await expect(page.getByText('ライブ表示')).toBeVisible();
		// データを読み込み、リアルタイム更新につながるまで待ってから確かめる
		await expect(page.getByText('ライブ更新').first()).toBeVisible({ timeout: 15_000 });

		expect(errors).toHaveLength(0);
	});
});
