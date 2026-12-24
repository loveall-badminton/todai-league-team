import { describe, expect, test } from 'vitest';
import { HSTS_HEADER, SECURITY_HEADERS, withSecurityHeaders } from './securityHeaders';

describe('withSecurityHeaders', () => {
	test('adds the security headers, and HSTS over https', () => {
		const response = withSecurityHeaders(
			new Response('ok'),
			new URL('https://league.example/ties')
		);
		for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
			expect(response.headers.get(name)).toBe(value);
		}
		expect(response.headers.get('strict-transport-security')).toBe(HSTS_HEADER);
	});

	test('does not send HSTS over plain http (local development)', () => {
		const response = withSecurityHeaders(new Response('ok'), new URL('http://localhost:5173/'));
		expect(response.headers.get('x-frame-options')).toBe('DENY');
		expect(response.headers.has('strict-transport-security')).toBe(false);
	});

	test('keeps a header the response already set', () => {
		const response = withSecurityHeaders(
			new Response('ok', { headers: { 'referrer-policy': 'no-referrer' } }),
			new URL('https://league.example/')
		);
		expect(response.headers.get('referrer-policy')).toBe('no-referrer');
	});

	test('copies a response whose headers cannot be changed', () => {
		const original = Response.redirect('https://league.example/auth/login', 303);
		const response = withSecurityHeaders(original, new URL('https://league.example/'));
		expect(response.status).toBe(303);
		expect(response.headers.get('location')).toBe('https://league.example/auth/login');
		expect(response.headers.get('x-frame-options')).toBe('DENY');
	});
});
