import { test, expect, type Page } from './support/fixtures';
import { choose, expectToast } from './support/ui';

/** 大会設定のフォーム(大会名の欄を持つ form) */
function leagueForm(page: Page) {
	return page.locator('form').filter({ has: page.locator('input[name^="eventName/"]') });
}

/** 得点ルールのフォーム(ルールコードの表示を持つ form)。最後のものは KNOCKOUT_21 */
function ruleForms(page: Page) {
	return page.locator('form').filter({ has: page.locator('.font-mono') });
}

async function saveLeague(page: Page) {
	await leagueForm(page).getByRole('button', { name: '保存' }).click();
	await expectToast(page, '設定を保存しました。');
}

async function saveRule(page: Page, form: ReturnType<typeof ruleForms>) {
	await form.getByRole('button', { name: '保存' }).click();
	await expectToast(page, '得点ルールを保存しました。');
}

test.describe('league settings', () => {
	test('loads the settings page with its forms', async ({ page }) => {
		await page.goto('/settings');
		await expect(page.locator('input[name^="eventName/"]')).toBeVisible();
		await expect(page.getByText('得点ルール').first()).toBeVisible();
	});

	test('updates the event name', async ({ page }) => {
		const eventName = page.locator('input[name^="eventName/"]');
		const updated = `E2Eテスト大会${Date.now()}`;
		await page.goto('/settings');
		const original = await eventName.inputValue();

		await eventName.fill(updated);
		await saveLeague(page);
		await page.reload();
		await expect(eventName).toHaveValue(updated);

		await eventName.fill(original);
		await saveLeague(page);
	});

	test('changes the lineup reveal policy', async ({ page }) => {
		const policy = leagueForm(page).getByRole('combobox', { name: 'オーダー公開' });
		await page.goto('/settings');
		await expect(policy).toContainText('試合開始時に公開');

		await choose(policy, '手動公開');
		await saveLeague(page);
		await page.reload();
		await expect(policy).toContainText('手動公開');

		await choose(policy, '試合開始時に公開');
		await saveLeague(page);
	});
});

test.describe('scoring rules', () => {
	test('updates a rule name', async ({ page }) => {
		const name = ruleForms(page).first().locator('input[name^="name/"]');
		await page.goto('/settings');
		const original = await name.inputValue();
		const updated = `E2E-Rule-${Date.now()}`;

		await name.fill(updated);
		await saveRule(page, ruleForms(page).first());
		await page.reload();
		await expect(name).toHaveValue(updated);

		await name.fill(original);
		await saveRule(page, ruleForms(page).first());
	});

	test('updates a numeric field', async ({ page }) => {
		const interval = ruleForms(page)
			.last()
			.locator('label')
			.filter({ hasText: 'インターバル' })
			.locator('input');
		await page.goto('/settings');
		const original = await interval.inputValue();
		const updated = original === '13' ? '12' : '13';

		await interval.fill(updated);
		await saveRule(page, ruleForms(page).last());
		await page.reload();
		await expect(interval).toHaveValue(updated);

		await interval.fill(original);
		await saveRule(page, ruleForms(page).last());
	});
});
