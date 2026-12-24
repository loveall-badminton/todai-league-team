import type { Page } from '@playwright/test';

/**
 * ページの hydration が終わるまで待つ。終わる前に入力した値は、hydration で初期値に戻される。
 * 目印はルートのレイアウト(src/routes/+layout.svelte)の onMount が付ける。
 */
export async function waitForHydration(page: Page) {
	await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 15_000 });
}
