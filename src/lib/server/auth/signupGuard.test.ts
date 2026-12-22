import { describe, expect, it } from 'vitest';
import { isPublicSignUpBlocked, isSignUpPath } from './signupGuard';

describe('isSignUpPath', () => {
	it('matches better-auth sign-up endpoints', () => {
		expect(isSignUpPath('/api/auth/sign-up/email')).toBe(true);
		expect(isSignUpPath('/api/auth/sign-up')).toBe(true);
	});

	it('does not match other auth endpoints or look-alikes', () => {
		expect(isSignUpPath('/api/auth/sign-in/email')).toBe(false);
		expect(isSignUpPath('/api/auth/get-session')).toBe(false);
		expect(isSignUpPath('/api/auth/sign-up-extra')).toBe(false);
	});
});

describe('isPublicSignUpBlocked', () => {
	const prod = { hostname: 'todai-league.example.workers.dev' };

	it('blocks sign-up on a deployed host by default', () => {
		expect(isPublicSignUpBlocked({ ...prod, pathname: '/api/auth/sign-up/email' })).toBe(true);
	});

	it('leaves non sign-up paths alone', () => {
		expect(isPublicSignUpBlocked({ ...prod, pathname: '/api/auth/sign-in/email' })).toBe(false);
	});

	it('allows sign-up on localhost for local dev and e2e', () => {
		for (const hostname of ['localhost', '127.0.0.1', '[::1]', '0.0.0.0']) {
			expect(isPublicSignUpBlocked({ hostname, pathname: '/api/auth/sign-up/email' })).toBe(false);
		}
	});

	it('allows sign-up only when ALLOW_PUBLIC_SIGNUP is exactly true', () => {
		const path = { ...prod, pathname: '/api/auth/sign-up/email' };
		expect(isPublicSignUpBlocked({ ...path, allowPublicSignUp: 'true' })).toBe(false);
		expect(isPublicSignUpBlocked({ ...path, allowPublicSignUp: ' TRUE ' })).toBe(false);
		expect(isPublicSignUpBlocked({ ...path, allowPublicSignUp: '1' })).toBe(true);
		expect(isPublicSignUpBlocked({ ...path, allowPublicSignUp: '' })).toBe(true);
		expect(isPublicSignUpBlocked({ ...path, allowPublicSignUp: null })).toBe(true);
	});
});
