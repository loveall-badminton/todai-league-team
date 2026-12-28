import { expect, type Locator, type Page } from '@playwright/test';

/**
 * AppSelect(ブラウザの <select>)で項目を選ぶ。
 * ラベルの中にある選択欄は page.getByRole('combobox', { name: 'ラベル' }) で取れる。
 */
export async function choose(select: Locator, option: string) {
	await select.selectOption({ label: option });
	await expect(select.locator('option:checked')).toHaveText(option);
}

/** AppSelect で先頭の項目(未選択の表示を除く)を選び、選んだ項目の名前を返す */
export async function chooseFirst(select: Locator): Promise<string> {
	const option = select.locator('option:not([disabled]):not([value=""])').first();
	const label = (await option.textContent())?.trim() ?? '';
	await select.selectOption({ label });
	await expect(select.locator('option:checked')).toHaveText(label);
	return label;
}

/** 保存などの結果を伝えるトースト(svelte-sonner)が出るまで待つ */
export async function expectToast(page: Page, text: string | RegExp) {
	await expect(page.locator('[data-sonner-toast]').filter({ hasText: text }).first()).toBeVisible();
}
