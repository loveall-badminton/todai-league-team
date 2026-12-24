import { test, expect } from './support/fixtures';
import { createTeam } from './support/league';
import { expectToast } from './support/ui';

test.describe.serial('finals operations', () => {
	const TS = Date.now();

	test('setup: two teams in each group and their round-robins', async ({ page }) => {
		test.setTimeout(60_000);
		await createTeam(page, `E2E-Fin1-${TS}`, 'Aリーグ');
		await createTeam(page, `E2E-Fin2-${TS}`, 'Aリーグ');
		await createTeam(page, `E2E-Fin3-${TS}`, 'Bリーグ');
		await createTeam(page, `E2E-Fin4-${TS}`, 'Bリーグ');

		for (const group of ['A', 'B']) {
			await page.goto(`/groups/${group}`);
			await page.getByRole('button', { name: '総当たり生成' }).click();
			await expectToast(page, /件の対戦を生成しました/);
		}
	});

	test('shows the finals page', async ({ page }) => {
		await page.goto('/finals');
		await expect(page.getByText('決勝トーナメント')).toBeVisible();
	});

	test('generates the semifinals', async ({ page }) => {
		await page.goto('/finals');
		const generate = page.getByRole('button', { name: '準決勝生成' });
		await expect(generate).toBeEnabled();
		await generate.click();
		await expectToast(page, /件の準決勝を生成しました。/);

		await page.reload();
		await expect(page.getByText(/X-1|X-2/).first()).toBeVisible();

		// 準決勝が終わるまで、5位決定戦は生成できない
		await page.getByRole('tab', { name: '5位決定戦' }).click();
		await expect(page.getByRole('button', { name: '5位決定戦生成' })).toBeDisabled();
	});
});
