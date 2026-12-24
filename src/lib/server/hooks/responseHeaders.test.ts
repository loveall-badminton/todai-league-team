import type { RequestEvent } from '@sveltejs/kit';
import { describe, expect, test } from 'vitest';
import { handlePrivateCache, handleStaticAssetCache, isStaticAsset } from './responseHeaders';

function run(
	handle: typeof handlePrivateCache,
	path: string,
	response: Response,
	locals: Partial<App.Locals> = {}
) {
	const event = { url: new URL(`https://example.test${path}`), locals } as unknown as RequestEvent;
	return handle({ event, resolve: async () => response });
}

describe('isStaticAsset', () => {
	test('matches built assets, the favicon, robots.txt and version.json only', () => {
		expect(isStaticAsset('/_app/immutable/chunks/a.js')).toBe(true);
		expect(isStaticAsset('/favicon.svg')).toBe(true);
		expect(isStaticAsset('/robots.txt')).toBe(true);
		expect(isStaticAsset('/_app/version.json')).toBe(true);
		expect(isStaticAsset('/_app/remote/abc')).toBe(false);
		expect(isStaticAsset('/settings')).toBe(false);
	});
});

describe('handleStaticAssetCache', () => {
	test('caches built assets for a year and version.json briefly', async () => {
		const asset = await run(handleStaticAssetCache, '/_app/immutable/a.js', new Response('x'));
		expect(asset.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');

		const version = await run(handleStaticAssetCache, '/_app/version.json', new Response('{}'));
		expect(version.headers.get('cache-control')).toBe(
			'public, max-age=300, stale-while-revalidate=600'
		);

		const page = await run(handleStaticAssetCache, '/settings', new Response('x'));
		expect(page.headers.get('cache-control')).toBeNull();
	});
});

describe('handlePrivateCache', () => {
	const user = { id: 'u1' } as App.Locals['user'];

	test('marks responses for a signed-in user private unless they set their own', async () => {
		const page = await run(handlePrivateCache, '/live', new Response('x'), { user });
		expect(page.headers.get('cache-control')).toBe('private, no-cache');

		const own = new Response('x', { headers: { 'cache-control': 'no-store' } });
		const kept = await run(handlePrivateCache, '/live', own, { user });
		expect(kept.headers.get('cache-control')).toBe('no-store');
	});

	test('leaves responses without a user alone', async () => {
		const response = await run(handlePrivateCache, '/auth/login', new Response('x'));
		expect(response.headers.get('cache-control')).toBeNull();
	});
});
