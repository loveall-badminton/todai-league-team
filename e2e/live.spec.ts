import { test, expect } from './support/fixtures';

test('loads the live page without console errors', async ({ page }) => {
	const errors: string[] = [];
	page.on('console', (msg) => {
		if (msg.type() === 'error') errors.push(msg.text());
	});

	await page.goto('/live');
	await expect(page.getByText('ライブ表示')).toBeVisible();

	expect(errors).toHaveLength(0);
});

// ライブ画面はサーバーで描く。最初の HTML に中身が入り、読み込み中の仮の形は出ない
test('the server renders the live pages with their data', async ({ page }) => {
	for (const path of ['/live', '/live/standings']) {
		const html = await (await page.request.get(path)).text();
		expect(html).toContain('ライブ表示');
		expect(html).not.toContain('aria-label="読み込み中"');
	}
	// 文は文節ごとの要素に分かれて描かれるので、タグを外して比べる
	const missing = await (await page.request.get('/live/ties/no-such-tie')).text();
	expect(missing.replace(/<[^>]*>/g, '')).toContain('この対戦は見つかりませんでした。');
});
