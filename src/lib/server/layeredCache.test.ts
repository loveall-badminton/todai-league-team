import { beforeEach, describe, expect, test, vi } from 'vitest';
import * as v from 'valibot';

const mockGetRequestEvent = vi.hoisted(() => vi.fn());
const mockEnv = vi.hoisted(() => ({}) as { LIVE_BOARD?: unknown });
const mockWaitUntil = vi.hoisted(() => ({
	current: ((promise: Promise<unknown>) => void promise) as (promise: Promise<unknown>) => void
}));

vi.mock('$app/server', () => ({
	getRequestEvent: mockGetRequestEvent
}));

// エッジ層(Cache API)は開発中は使わないので、本番と同じく dev を false にする
vi.mock('$app/env', () => ({ dev: false }));

vi.mock('cloudflare:workers', () => ({
	env: mockEnv,
	waitUntil: (promise: Promise<unknown>) => mockWaitUntil.current(promise)
}));

function setupRequest(params: { liveBoard?: unknown; waitUntil?: ReturnType<typeof vi.fn> }) {
	mockGetRequestEvent.mockReturnValue({
		url: new URL('https://example.com/'),
		request: new Request('https://example.com/')
	});
	if (params.liveBoard) mockEnv.LIVE_BOARD = params.liveBoard;
	else delete mockEnv.LIVE_BOARD;
	mockWaitUntil.current = (params.waitUntil ?? vi.fn()) as (promise: Promise<unknown>) => void;
	vi.stubGlobal('caches', undefined);
}

import { createLayeredJsonCache } from './layeredCache';

const schema = v.object({ value: v.number() });

function createCache() {
	return createLayeredJsonCache({
		namespace: 'test-cache',
		version: 1,
		schema,
		ttlSeconds: 3,
		invalidateOn: ['score']
	});
}

function setupEvent(params: { doResponse?: Response | null; fetchSpy?: ReturnType<typeof vi.fn> }) {
	const fetchSpy =
		params.fetchSpy ??
		vi.fn(
			async () => params.doResponse ?? Response.json({ ok: false, version: 5 }, { status: 404 })
		);
	const waitUntil = vi.fn();
	setupRequest({ liveBoard: { getByName: () => ({ fetch: fetchSpy }) }, waitUntil });
	return { fetchSpy, waitUntil };
}

describe('createLayeredJsonCache', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	test('fresh skips the edge layer, reads the DO and rewrites the edge entry', async () => {
		const { fetchSpy, waitUntil } = setupEvent({
			doResponse: Response.json({ ok: true, data: { value: 2 }, version: 5 })
		});
		// エッジには失効前の古い値が残っている
		const written: unknown[] = [];
		const edgeCache = {
			match: vi.fn(async () => Response.json({ value: 1 })),
			put: vi.fn(async (_key: Request, response: Response) => {
				written.push(await response.json());
			})
		};
		vi.stubGlobal('caches', { default: edgeCache });
		mockWaitUntil.current = waitUntil as (promise: Promise<unknown>) => void;
		const cache = createCache();
		const compute = vi.fn(async () => ({ value: 0 }));

		expect(await cache.remember({ parts: ['a'] }, compute)).toEqual({ value: 1 });
		expect(fetchSpy).not.toHaveBeenCalled();

		expect(await cache.remember({ parts: ['a'] }, compute, { fresh: true })).toEqual({ value: 2 });
		expect(fetchSpy).toHaveBeenCalledTimes(1);
		expect(edgeCache.match).toHaveBeenCalledTimes(1);
		expect(edgeCache.put).toHaveBeenCalledTimes(1);
		// エッジへの書き込みは waitUntil に渡されるので、終わるのを待つ
		await Promise.all(waitUntil.mock.calls.map(([promise]) => promise));
		expect(written).toEqual([{ value: 2 }]);
		expect(compute).not.toHaveBeenCalled();
	});

	test('returns DO-cached value without recomputing', async () => {
		const { fetchSpy } = setupEvent({
			doResponse: Response.json({ ok: true, data: { value: 42 }, version: 5 })
		});
		const compute = vi.fn(async () => ({ value: 0 }));

		const result = await createCache().remember({ parts: ['a'] }, compute);

		expect(result).toEqual({ value: 42 });
		expect(compute).not.toHaveBeenCalled();
		expect(fetchSpy).toHaveBeenCalledTimes(1);
	});

	test('computes on DO miss and writes the fresh value back with topics', async () => {
		const { fetchSpy } = setupEvent({});
		const compute = vi.fn(async () => ({ value: 7 }));

		const result = await createCache().remember({ parts: ['a'] }, compute);

		expect(result).toEqual({ value: 7 });
		expect(compute).toHaveBeenCalledTimes(1);

		const putCall = fetchSpy.mock.calls.find(
			(call: unknown[]) => (call[1] as RequestInit | undefined)?.method === 'PUT'
		);
		expect(putCall).toBeDefined();
		const body = JSON.parse(String((putCall![1] as RequestInit).body)) as {
			key: string;
			data: unknown;
			topics: string[];
			version: number;
		};
		expect(body).toMatchObject({
			data: { value: 7 },
			topics: ['score'],
			scopes: null,
			version: 5
		});
		expect(body.key).toContain('test-cache');
		expect(body.key).toContain('/a');
	});

	test('recomputes when DO returns schema-invalid data', async () => {
		setupEvent({ doResponse: Response.json({ ok: true, data: { value: 'broken' }, version: 5 }) });
		const compute = vi.fn(async () => ({ value: 1 }));

		const result = await createCache().remember({ parts: ['a'] }, compute);

		expect(result).toEqual({ value: 1 });
		expect(compute).toHaveBeenCalledTimes(1);
	});

	test('falls back to compute when the LiveBoard binding is unavailable', async () => {
		setupRequest({});
		const compute = vi.fn(async () => ({ value: 3 }));

		const result = await createCache().remember({ parts: ['a'] }, compute);

		expect(result).toEqual({ value: 3 });
		expect(compute).toHaveBeenCalledTimes(1);
	});

	test('skips the DO write when no version could be obtained', async () => {
		const fetchSpy = vi.fn(async () => Response.json({ unexpected: true }, { status: 404 }));
		setupEvent({ fetchSpy });
		const compute = vi.fn(async () => ({ value: 5 }));

		const result = await createCache().remember({ parts: ['a'] }, compute);

		expect(result).toEqual({ value: 5 });
		const putCall = fetchSpy.mock.calls.find(
			(call: unknown[]) => (call[1] as RequestInit | undefined)?.method === 'PUT'
		);
		expect(putCall).toBeUndefined();
	});

	test('falls back to compute when the DO fetch fails', async () => {
		const fetchSpy = vi.fn(async () => {
			throw new Error('DO unreachable');
		});
		setupEvent({ fetchSpy });
		const compute = vi.fn(async () => ({ value: 9 }));

		const result = await createCache().remember({ parts: ['a'] }, compute);

		expect(result).toEqual({ value: 9 });
		expect(compute).toHaveBeenCalledTimes(1);
	});

	test('sends the scopes declared by scopesFor with the DO write', async () => {
		const { fetchSpy } = setupEvent({});
		await createCache().remember({ parts: ['a'] }, async () => ({ value: 7 }), {
			scopesFor: (value) => [`match:m${value.value}`]
		});
		expect(putBody(fetchSpy)).toMatchObject({ scopes: ['match:m7'], version: 5 });
	});

	test('rememberScoped caches the value and sends the scopes returned by compute', async () => {
		const { fetchSpy } = setupEvent({});
		const result = await createCache().rememberScoped({ parts: ['a'] }, async () => ({
			value: { value: 2 },
			scopes: ['match:x']
		}));
		expect(result).toEqual({ value: 2 });
		expect(putBody(fetchSpy)).toMatchObject({ data: { value: 2 }, scopes: ['match:x'] });
	});
});

function putBody(fetchSpy: ReturnType<typeof vi.fn>) {
	const putCall = fetchSpy.mock.calls.find(
		(call: unknown[]) => (call[1] as RequestInit | undefined)?.method === 'PUT'
	);
	expect(putCall).toBeDefined();
	return JSON.parse(String((putCall![1] as RequestInit).body)) as Record<string, unknown>;
}
