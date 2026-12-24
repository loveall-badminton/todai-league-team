import { test as base, expect, type Page } from '@playwright/test';
import { waitForHydration } from './hydration';

/**
 * e2e の spec はこの test を使う(eslint が @playwright/test からの直接の import を止める)。
 *
 * page.goto と page.reload は、ページの hydration が終わるまで待ってから返る。
 * hydration 前はボタンを押しても何も起きないので、決まった時間だけ待たずに済む。
 * waitUntil: 'commit' を渡したときは、hydration の前を確かめたいものとして待たない。
 */
export const test = base.extend({
	page: async ({ page }, use) => {
		await use(waitForHydrationOnLoad(page));
	}
});

export { expect };
export type { Page };

/** page.goto / page.reload が hydration まで待つようにする。新しく開いた page にも使う */
export function waitForHydrationOnLoad(page: Page): Page {
	const goto = page.goto.bind(page);
	const reload = page.reload.bind(page);
	page.goto = async (url, options) => {
		const response = await goto(url, options);
		if (options?.waitUntil !== 'commit') await waitForHydration(page);
		return response;
	};
	page.reload = async (options) => {
		const response = await reload(options);
		if (options?.waitUntil !== 'commit') await waitForHydration(page);
		return response;
	};
	return page;
}
