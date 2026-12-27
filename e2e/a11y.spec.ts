import AxeBuilder from '@axe-core/playwright';
import { test, expect } from './support/fixtures';
import { makeTeam, setUpStartedTie } from './support/league';

/**
 * 実際のページを axe で調べる(コントラスト、名前のないボタン、見出しの順など)。
 * Storybook の見本は部品ごとに調べているので、ここでは部品を組み合わせたページを、
 * ライトとダークの両方で調べる。
 */
test.describe.serial('accessibility of real pages', () => {
	const TS = Date.now();
	const TEAM_A = makeTeam(`E2E-A11yA-${TS}`, `E2E-YA-${TS}`);
	const TEAM_B = makeTeam(`E2E-A11yB-${TS}`, `E2E-YB-${TS}`);
	let tieId: string;
	let matchUrl: string;

	test('setup: a started tie', async ({ page }) => {
		test.setTimeout(60_000);
		const tie = await setUpStartedTie(page, { code: `Y-${TS}`, teamA: TEAM_A, teamB: TEAM_B });
		tieId = tie.tieId;
		matchUrl = tie.matchUrls[0];
	});

	// 運営の画面は PC で、審判・チーム・ライブの画面はスマホで使う
	const runs = [
		{ colorScheme: 'light', device: 'pc' },
		{ colorScheme: 'dark', device: 'pc' },
		{ colorScheme: 'light', device: 'phone' },
		{ colorScheme: 'dark', device: 'phone' }
	] as const;

	for (const { colorScheme, device } of runs) {
		test(`pages have no axe violations (${colorScheme}, ${device})`, async ({ page }) => {
			test.setTimeout(120_000);
			await page.emulateMedia({ colorScheme });
			if (device === 'phone') await page.setViewportSize({ width: 375, height: 667 });

			const phonePaths = ['/live', '/live/standings', `/live/ties/${tieId}`, matchUrl];
			const paths =
				device === 'phone'
					? phonePaths
					: [
							'/',
							'/teams',
							'/groups',
							'/finals',
							'/ties',
							`/ties/${tieId}`,
							'/live',
							'/live/standings',
							`/live/ties/${tieId}`,
							matchUrl,
							'/settings',
							'/settings/accounts',
							'/docs/team/scoring'
						];

			const failures: string[] = [];
			for (const path of paths) {
				await page.goto(path);
				// 読み込み中の形(Skeleton)ではなく、中身が出てから調べる
				await expect(page.locator('[role="status"][aria-label="読み込み中"]')).toHaveCount(0);
				const { violations } = await new AxeBuilder({ page }).analyze();
				for (const violation of violations) {
					const targets = violation.nodes.map((node) => node.target.join(' ')).slice(0, 3);
					const detail =
						violation.id === 'color-contrast'
							? ` [${violation.nodes
									.slice(0, 3)
									.map((node) => node.any[0]?.message ?? '')
									.join(' / ')}]`
							: '';
					failures.push(
						`${path} ${violation.id}: ${violation.help} — ${targets.join(' | ')}${detail}`
					);
				}
			}
			expect(failures).toEqual([]);
		});
	}
});
