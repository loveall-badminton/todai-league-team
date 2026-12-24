import { test, expect } from './support/fixtures';

// セッションは better-auth の Cookie キャッシュ(session_data)で確かめ、参照系では D1 を読まない。
// キャッシュが切れた(無い)ときは、その応答で付け直されること。付け直されないと、
// 以後のリクエストが毎回 D1 でセッションを読むことになる。
test('the session cookie cache is issued again when it is missing', async ({ page, context }) => {
	await context.clearCookies({ name: 'better-auth.session_data' });

	const response = await page.request.get('/settings', { maxRedirects: 0 });

	expect(response.status()).toBe(200);
	const setCookies = (await response.headersArray())
		.filter((header) => header.name.toLowerCase() === 'set-cookie')
		.map((header) => header.value);
	expect(setCookies.some((value) => value.includes('better-auth.session_data='))).toBe(true);
	const names = (await context.cookies()).map((cookie) => cookie.name);
	expect(names).toContain('better-auth.session_data');
});
