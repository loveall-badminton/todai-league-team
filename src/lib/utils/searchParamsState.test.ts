import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as v from 'valibot';

const mocks = vi.hoisted(() => ({
	page: { url: new URL('https://example.test/ties') },
	goto: vi.fn(async () => undefined)
}));
vi.mock('$app/state', () => ({ page: mocks.page }));
vi.mock('$app/navigation', () => ({ goto: mocks.goto }));

import { SearchParamsState } from './searchParamsState.svelte';

const schema = v.object({
	filter: v.optional(v.picklist(['all', 'playing', 'done']), 'all'),
	court: v.optional(v.string())
});

function at(search: string) {
	mocks.page.url = new URL(`https://example.test/ties${search}`);
	return new SearchParamsState(schema, { href: (s) => `/ties${s}` });
}

describe('SearchParamsState', () => {
	beforeEach(() => mocks.goto.mockClear());

	it('reads the URL through the schema', () => {
		expect(at('?filter=done').current).toEqual({ filter: 'done' });
		expect(at('').current).toEqual({ filter: 'all' });
	});

	it('falls back to the schema defaults when the URL does not fit', () => {
		expect(at('?filter=nope').current).toEqual({ filter: 'all' });
	});

	it('writes the URL without adding history, keeping other keys', () => {
		expect(at('?court=2&page=3').set({ filter: 'playing' })).toBe(true);
		expect(mocks.goto).toHaveBeenCalledWith('/ties?court=2&page=3&filter=playing', {
			replace: true,
			reset: false
		});
	});

	it('leaves default values out of the URL', () => {
		at('?filter=done').set({ filter: 'all' });
		expect(mocks.goto).toHaveBeenCalledWith('/ties', { replace: true, reset: false });
	});

	it('refuses values that do not fit the schema', () => {
		expect(at('').set({ filter: 'nope' })).toBe(false);
		expect(mocks.goto).not.toHaveBeenCalled();
	});
});
