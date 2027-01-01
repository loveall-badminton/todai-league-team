import { test, expect } from './support/fixtures';

test.describe('page navigation', () => {
	test('the server already marks the current menu item', async ({ page }) => {
		// サーバーで描く HTML で選択中になっていないと、読み込むたびに選択中の色が後から付く
		const html = await (await page.request.get('/teams')).text();
		const teamLinks = (html.match(/<a [^>]*href="[^"]*teams"[^>]*>/g) ?? []).filter(
			(tag) => !tag.includes('/teams/')
		);
		expect(teamLinks.length).toBeGreaterThan(0);
		for (const tag of teamLinks) {
			expect(tag).toContain('bg-zinc-950');
			// 読み上げにも今のページだと伝える
			expect(tag).toContain('aria-current="page"');
		}
	});

	const PAGES = ['/', '/ties', '/settings', '/docs'];

	for (const path of PAGES) {
		test(`loads ${path} without errors`, async ({ page }) => {
			const errors: string[] = [];
			page.on('pageerror', (err) => errors.push(err.message));

			await page.goto(path);
			await expect(page).toHaveURL(path);

			expect(errors).toEqual([]);
		});
	}

	test('navigates between pages from the menu without console errors', async ({ page }) => {
		const errors: string[] = [];
		page.on('pageerror', (err) => errors.push(err.message));
		page.on('console', (msg) => {
			if (msg.type() === 'error') errors.push(msg.text());
		});

		await page.goto('/');
		for (const [name, path] of [
			['対戦管理', '/ties'],
			['設定', '/settings'],
			['ホーム', '/']
		] as const) {
			// メニューは画面幅でサイドバーとドロワーに分かれるので、見えている方を押す
			await page
				.getByRole('navigation')
				.filter({ visible: true })
				.getByRole('link', { name, exact: true })
				.click();
			await expect(page).toHaveURL(path);
		}

		expect(errors).toEqual([]);
	});
});

test.describe('docs page', () => {
	test('renders the sidebar sections and the main content', async ({ page }) => {
		const errors: string[] = [];
		page.on('pageerror', (err) => errors.push(err.message));

		await page.goto('/docs');
		const sidebar = page.locator('main').getByRole('complementary').first();
		for (const section of ['使い方ガイド', 'はじめに', '管理者マニュアル']) {
			await expect(sidebar.getByRole('paragraph').filter({ hasText: section })).toBeVisible();
		}
		await expect(page.getByRole('heading', { level: 1, name: '使い方ガイド' })).toBeVisible();

		expect(errors).toEqual([]);
	});

	test('opens an admin doc page', async ({ page }) => {
		await page.goto('/docs/admin/setup');
		await expect(page.getByRole('heading', { level: 1, name: 'セットアップ' })).toBeVisible();
		await expect(page.getByRole('heading', { level: 2, name: 'アカウント作成' })).toBeVisible();
		await expect(page.locator('aside a', { hasText: 'セットアップ' })).toBeVisible();
	});
});
