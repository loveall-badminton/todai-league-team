import { page } from 'vitest/browser';
import { afterEach, describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import ThemeSwitcher from './ThemeSwitcher.svelte';
import { theme, THEME_STORAGE_KEY } from '#lib/theme/theme.svelte.ts';

const root = document.documentElement;

function addThemeColorMeta(media: string) {
	const meta = document.createElement('meta');
	meta.name = 'theme-color';
	meta.media = media;
	document.head.appendChild(meta);
	return meta;
}

describe('ThemeSwitcher.svelte', () => {
	afterEach(() => {
		localStorage.removeItem(THEME_STORAGE_KEY);
		delete root.dataset.theme;
		document.head.querySelectorAll('meta[name="theme-color"]').forEach((meta) => meta.remove());
		theme.load();
	});

	it('follows the device until a theme is chosen', async () => {
		render(ThemeSwitcher);

		await expect
			.element(page.getByRole('radio', { name: '端末に合わせる' }))
			.toHaveAttribute('aria-checked', 'true');
		expect(root.dataset.theme).toBeUndefined();
	});

	it('saves the chosen theme, puts it on html and colours the browser bar', async () => {
		const lightMeta = addThemeColorMeta('(prefers-color-scheme: light)');
		const darkMeta = addThemeColorMeta('(prefers-color-scheme: dark)');
		render(ThemeSwitcher);

		await page.getByRole('radio', { name: 'ダーク' }).click();

		await expect
			.element(page.getByRole('radio', { name: 'ダーク' }))
			.toHaveAttribute('aria-checked', 'true');
		expect(root.dataset.theme).toBe('dark');
		expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('"dark"');
		expect([lightMeta.content, darkMeta.content]).toEqual(['#18181b', '#18181b']);

		await page.getByRole('radio', { name: '端末に合わせる' }).click();

		expect(root.dataset.theme).toBeUndefined();
		expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
		expect([lightMeta.content, darkMeta.content]).toEqual(['#ffffff', '#18181b']);
	});

	it('reads the saved theme back', async () => {
		localStorage.setItem(THEME_STORAGE_KEY, '"light"');
		theme.load();
		render(ThemeSwitcher);

		await expect
			.element(page.getByRole('radio', { name: 'ライト' }))
			.toHaveAttribute('aria-checked', 'true');
	});
});
