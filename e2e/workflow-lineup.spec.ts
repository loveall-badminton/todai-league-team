import { test, expect } from './support/fixtures';
import { createTie, fillLineup, importTeams, lineupFor, makeTeam } from './support/league';
import { confirmResult, playMatchToEnd } from './support/referee';
import { expectToast } from './support/ui';

const TS = Date.now();
const TEAM_A = makeTeam(`WF-A-${TS}`, `WF-A-${TS}`);
const TEAM_B = makeTeam(`WF-B-${TS}`, `WF-B-${TS}`);
const TIE_CODE = `W-${TS}`;

// 対戦画面からたどって、オーダー提出 → 承認 → 開始 → 試合 → 勝者確認 まで通す
test.describe.serial('lineup full workflow', () => {
	let tieUrl: string;

	test('setup: create teams and a tie', async ({ page }) => {
		await importTeams(page, [TEAM_A, TEAM_B]);
		const tieId = await createTie(page, {
			code: TIE_CODE,
			teamA: TEAM_A.name,
			teamB: TEAM_B.name
		});
		tieUrl = `/ties/${tieId}`;
	});

	for (const team of [TEAM_A, TEAM_B]) {
		test(`submits the lineup of ${team === TEAM_A ? 'team A' : 'team B'} from the tie page`, async ({
			page
		}) => {
			await page.goto(tieUrl);
			// チーム名の見出しと「入力ページ」を両方含む、いちばん内側の要素(パネルの見出し行)
			const panelHeader = page
				.locator('div')
				.filter({ has: page.getByRole('heading', { level: 2, name: team.name }) })
				.filter({ has: page.getByRole('link', { name: '入力ページ' }) })
				.last();
			await panelHeader.getByRole('link', { name: '入力ページ' }).click();
			await page.waitForURL(/\/ties\/.+\/lineups\/.+/);

			await fillLineup(page, lineupFor(team));
			await page.getByRole('button', { name: '提出する' }).click();
			await expectToast(page, 'オーダーを提出しました');
		});
	}

	test('approves both lineups and starts the tie', async ({ page }) => {
		await page.goto(tieUrl);
		const approve = page.getByRole('button', { name: '承認する' });
		await expect(approve).toHaveCount(2);
		await approve.first().click();
		await expect(approve).toHaveCount(1);
		await approve.first().click();
		await expect(approve).toHaveCount(0);

		await page.getByRole('button', { name: '対戦を開始' }).click();
		await expect(page.getByRole('link', { name: 'スコア入力' })).toHaveCount(5);
		await expect(page.getByText('進行中').first()).toBeVisible();
	});

	test('completes a match and records the referee and winner confirmation', async ({ page }) => {
		test.setTimeout(90_000);
		await page.goto(tieUrl);
		await page.getByRole('link', { name: 'スコア入力' }).first().click();
		await page.waitForURL(/\/referee\/.+/);

		await playMatchToEnd(page, 0);
		await confirmResult(page, '審判 太郎');

		// 対戦画面では、審判名が出て、運営の承認を待つ
		// (審判名は IconMeta で表示され、「審判:」ラベルは aria-label 側にある)
		await page.goto(tieUrl);
		await expect(page.getByLabel('審判: 審判 太郎').first()).toBeVisible();
		await expect(page.getByRole('button', { name: '運営承認' }).first()).toBeVisible();
	});
});
