import { test, expect } from './support/fixtures';

test.use({ viewport: { width: 375, height: 812 } });

test.describe('mobile viewport', () => {
	for (const path of ['/', '/live', '/groups']) {
		test(`loads ${path} on mobile without console errors`, async ({ page }) => {
			const errors: string[] = [];
			page.on('console', (msg) => {
				if (msg.type() === 'error') errors.push(msg.text());
			});

			await page.goto(path);
			await expect(page).toHaveURL(path);
			expect(errors).toHaveLength(0);
		});
	}
});
