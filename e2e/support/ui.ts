import { expect, type Locator, type Page } from '@playwright/test';

/**
 * AppSelect(bits-ui の Select)で項目を選ぶ。trigger は選択欄のボタン。
 * ラベルの中にある選択欄は page.getByRole('button', { name: 'ラベル' }) で取れる。
 */
export async function choose(trigger: Locator, option: string) {
	await trigger.click();
	await trigger.page().getByRole('option', { name: option, exact: true }).click();
	await expect(trigger).toContainText(option);
}

/** AppSelect で先頭の項目を選び、選んだ項目の名前を返す */
export async function chooseFirst(trigger: Locator): Promise<string> {
	await trigger.click();
	const option = trigger.page().getByRole('option').first();
	const label = (await option.textContent())?.trim() ?? '';
	await option.click();
	await expect(trigger).toContainText(label);
	return label;
}

/** 保存などの結果を伝えるトースト(svelte-sonner)が出るまで待つ */
export async function expectToast(page: Page, text: string | RegExp) {
	await expect(page.locator('[data-sonner-toast]').filter({ hasText: text }).first()).toBeVisible();
}
