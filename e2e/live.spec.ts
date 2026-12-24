import { test, expect } from './support/fixtures';

test('loads the live page without console errors', async ({ page }) => {
	const errors: string[] = [];
	page.on('console', (msg) => {
		if (msg.type() === 'error') errors.push(msg.text());
	});

	await page.goto('/live');
	// ライブ画面は CSR のみ(ssr=false)。予定を読み込んで描画するまで待つ
	await expect(page.getByText('ライブ表示')).toBeVisible();

	expect(errors).toHaveLength(0);
});
