import { expect, type Browser, type Page } from '@playwright/test';
import { waitForHydrationOnLoad } from './fixtures';
import { choose, expectToast } from './ui';

export type AccountType = '一般参加者' | 'チーム' | '運営';

/** アカウント管理画面の「アカウント発行」から発行する */
export async function createAccount(
	page: Page,
	account: { accountId: string; name: string; password: string; type?: AccountType; team?: string }
) {
	await page.goto('/settings/accounts');
	const form = page.locator('form').filter({ has: page.getByRole('button', { name: '発行' }) });
	if (account.type) await choose(form.getByRole('combobox', { name: '種別' }), account.type);
	if (account.team)
		await choose(form.getByRole('combobox', { name: 'チーム', exact: true }), account.team);
	await form.getByRole('textbox', { name: 'ID' }).fill(account.accountId);
	await form.getByRole('textbox', { name: '表示名' }).fill(account.name);
	await form.locator('input[name^="password/"]').fill(account.password);
	await form.getByRole('button', { name: '発行' }).click();
	await expectToast(page, 'アカウントを発行しました。');
	await expect(accountRow(page, account.accountId)).toBeVisible();
}

/** 発行済みアカウントの表の行 */
export function accountRow(page: Page, accountId: string) {
	return page.getByRole('table').locator('tr').filter({ hasText: accountId });
}

/** ログイン画面からログインする(ログイン後の画面に移るまで待つ) */
export async function login(page: Page, accountId: string, password: string) {
	await page.goto('/auth/login');
	await page.getByRole('textbox', { name: 'ID' }).fill(accountId);
	// パスワード欄のラベルには表示切り替えボタンも入っているので、name で取る
	await page.locator('input[name^="password/"]').fill(password);
	await page.getByRole('button', { name: 'ログイン' }).click();
	await page.waitForURL((url) => !url.pathname.startsWith('/auth/'));
}

/** 管理者のセッションを持たない新しいブラウザで、別のアカウントとしてログインする */
export async function loginInNewContext(browser: Browser, accountId: string, password: string) {
	const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
	const page = waitForHydrationOnLoad(await context.newPage());
	await login(page, accountId, password);
	return { context, page };
}
