import { test, expect, type Page } from './support/fixtures';
import { waitForHydration } from './support/hydration';

/** アプリの JS を止めておく。返す関数を呼ぶと読み込ませる */
async function holdAppScripts(page: Page) {
	let release!: () => void;
	const released = new Promise<void>((resolve) => (release = resolve));
	await page.route(/\/_app\/immutable\/.+\.js$/, async (route) => {
		await released;
		await route.continue();
	});
	return release;
}

// 画面が出てから hydration が終わるまでのあいだに入力した値が、hydration で消えないこと
// (src/app.html が記録し、src/lib/utils/preHydrationInput.ts が戻す)
test('keeps a value typed before hydration and saves it', async ({ page }) => {
	// アプリの JS を止めておき、入力し終わってから読み込ませる
	const releaseScripts = await holdAppScripts(page);

	await page.goto('/settings', { waitUntil: 'commit' });
	const eventName = page.locator('input[name^="eventName/"]');
	const original = await eventName.inputValue();
	const typed = `hydration-${Date.now()}`;
	await eventName.fill(typed);
	await expect(page.locator('html[data-hydrated]')).toHaveCount(0);

	releaseScripts();
	await waitForHydration(page);
	await expect(eventName).toHaveValue(typed);

	const save = page
		.locator('form')
		.filter({ has: eventName })
		.getByRole('button', { name: '保存' });
	await save.click();
	await expect(page.getByText('設定を保存しました。').first()).toBeVisible();
	await page.reload();
	await expect(eventName).toHaveValue(typed);

	// 元に戻す
	await waitForHydration(page);
	await eventName.fill(original);
	await save.click();
	await expect(page.getByText('設定を保存しました。').first()).toBeVisible();
});

test.describe('login page', () => {
	test.use({ storageState: { cookies: [], origins: [] } });

	test('keeps the account and password typed before hydration', async ({ page }) => {
		const releaseScripts = await holdAppScripts(page);
		await page.goto('/auth/login', { waitUntil: 'commit' });
		const accountId = page.locator('input[name^="accountId/"]');
		const password = page.locator('input[name^="password/"]');
		await accountId.fill('team01');
		await password.fill('typed-before-hydration');

		releaseScripts();
		await waitForHydration(page);

		await expect(accountId).toHaveValue('team01');
		await expect(password).toHaveValue('typed-before-hydration');
	});
});
