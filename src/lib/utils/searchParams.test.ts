import { describe, expect, test } from 'vitest';
import * as v from 'valibot';
import { parseSearchParams, searchParamsToObject } from './searchParams';

describe('searchParams utils', () => {
	const schema = v.object({
		filter: v.optional(v.picklist(['all', 'playing'] as const), 'all')
	});

	test('parses URLSearchParams with a valibot schema', () => {
		const parsed = parseSearchParams(new URLSearchParams('filter=playing'), schema, {
			filter: 'all'
		});

		expect(parsed).toEqual({ filter: 'playing' });
	});

	test('returns fallback for invalid search params', () => {
		const parsed = parseSearchParams(new URLSearchParams('filter=unknown'), schema, {
			filter: 'all'
		});

		expect(parsed).toEqual({ filter: 'all' });
	});

	test('keeps repeated keys as arrays before validation', () => {
		expect(searchParamsToObject(new URLSearchParams('tag=a&tag=b'))).toEqual({
			tag: ['a', 'b']
		});
	});
});
