import type { RequestEvent } from '@sveltejs/kit';
import { beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	env: {} as Record<string, unknown>,
	getSession: vi.fn(),
	createAuth: vi.fn(),
	svelteKitHandler: vi.fn(),
	getAuthProfile: vi.fn(),
	limit: vi.fn()
}));

vi.mock('cloudflare:workers', () => ({ env: mocks.env }));
vi.mock('$app/env', () => ({ building: false, dev: false, browser: false }));
vi.mock('better-auth/svelte-kit', () => ({ svelteKitHandler: mocks.svelteKitHandler }));
vi.mock('#lib/server/auth.ts', () => ({ createAuth: mocks.createAuth }));
vi.mock('#lib/server/auth/access.ts', () => ({ getAuthProfile: mocks.getAuthProfile }));
// 本物は partyserver(cloudflare: の import)を読むので、パスの判定だけ差し替える
vi.mock('#lib/server/realtime/liveSocket.ts', () => ({
	isPartyPath: (pathname: string) => pathname.startsWith('/parties/')
}));

import { handleAuth } from './auth';

const session = { session: { id: 's1' }, user: { id: 'u1', role: 'admin' } };

function event(path: string, init: RequestInit = {}) {
	const url = new URL(`https://example.test${path}`);
	return {
		url,
		request: new Request(url, init),
		locals: {}
	} as unknown as RequestEvent;
}

function run(e: RequestEvent) {
	return handleAuth({ event: e, resolve: async () => new Response('page') });
}

beforeEach(() => {
	vi.clearAllMocks();
	for (const key of Object.keys(mocks.env)) delete mocks.env[key];
	Object.assign(mocks.env, {
		DB: {},
		BETTER_AUTH_SECRET: 'secret',
		AUTH_RATE_LIMITER: { limit: mocks.limit }
	});
	mocks.createAuth.mockReturnValue({ api: { getSession: mocks.getSession } });
	mocks.svelteKitHandler.mockImplementation(({ event: e, resolve }) => resolve(e));
	mocks.limit.mockResolvedValue({ success: true });
	mocks.getAuthProfile.mockResolvedValue({ role: 'admin' });
});

describe('handleAuth', () => {
	test('lets static assets through without touching auth', async () => {
		const response = await run(event('/_app/immutable/a.js'));
		expect(await response.text()).toBe('page');
		expect(mocks.createAuth).not.toHaveBeenCalled();
	});

	test('fails clearly without a secret', async () => {
		delete mocks.env.BETTER_AUTH_SECRET;
		await expect(run(event('/settings'))).rejects.toThrow('BETTER_AUTH_SECRET is not configured');
	});

	test('redirects a page request without a session to the login page', async () => {
		mocks.getSession.mockResolvedValue(null);
		const response = await run(event('/ties?phase=group_a'));
		expect(response.status).toBe(303);
		expect(response.headers.get('location')).toBe(
			'/auth/login?redirectTo=%2Fties%3Fphase%3Dgroup_a'
		);
	});

	test('answers 401 to remote calls, APIs and live sockets without a session', async () => {
		mocks.getSession.mockResolvedValue(null);
		for (const path of ['/_app/remote/x', '/api/x', '/parties/live-board/live']) {
			expect((await run(event(path))).status).toBe(401);
		}
	});

	test('trusts the cookie cache for reads and checks the database for writes', async () => {
		mocks.getSession.mockResolvedValue(session);
		await run(event('/settings'));
		expect(mocks.getSession).toHaveBeenLastCalledWith(
			expect.objectContaining({ query: undefined })
		);
		await run(event('/_app/remote/x', { method: 'POST' }));
		expect(mocks.getSession).toHaveBeenLastCalledWith(
			expect.objectContaining({ query: { disableCookieCache: true } })
		);
	});

	test('puts the session in locals, and the profile only where pages need it', async () => {
		mocks.getSession.mockResolvedValue(session);
		const settings = event('/settings');
		await run(settings);
		expect(settings.locals).toMatchObject({ session: session.session, user: session.user });
		expect(settings.locals.authProfile).toBeUndefined();

		const referee = event('/referee/m1');
		await run(referee);
		expect(referee.locals.authProfile).toEqual({ role: 'admin' });
	});

	test('reuses one auth instance per database and origin', async () => {
		mocks.getSession.mockResolvedValue(session);
		await run(event('/settings'));
		await run(event('/settings'));
		expect(mocks.createAuth).toHaveBeenCalledTimes(1);
	});

	test('blocks public sign-up and rate-limits writes to public auth endpoints', async () => {
		const signUp = await run(event('/api/auth/sign-up/email', { method: 'POST' }));
		expect(signUp.status).toBe(403);

		mocks.limit.mockResolvedValue({ success: false });
		const login = await run(event('/auth/login', { method: 'POST' }));
		expect(login.status).toBe(429);
		expect(login.headers.get('retry-after')).toBe('60');

		const page = await run(event('/auth/login'));
		expect(await page.text()).toBe('page');
		expect(mocks.getSession).not.toHaveBeenCalled();
	});
});
