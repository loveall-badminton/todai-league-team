import { test, expect } from './support/fixtures';

test.describe('authorization guards', () => {
	test.use({ storageState: { cookies: [], origins: [] } });

	for (const route of ['/settings', '/settings/accounts', '/settings/design', '/finals']) {
		test(`redirects visitors without a session from ${route} to login`, async ({ page }) => {
			await page.goto(route);
			await expect(page).toHaveURL(/\/auth\/login/);
		});
	}
});
