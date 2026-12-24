import { describe, expect, it, vi } from 'vitest';
import {
	RATE_LIMIT_PERIOD_SECONDS,
	checkRateLimit,
	rateLimitResponse,
	type RateLimiter
} from './ratelimit';

describe('checkRateLimit', () => {
	it('allows when the limiter reports success', async () => {
		const limiter: RateLimiter = { limit: vi.fn(async () => ({ success: true })) };
		await expect(checkRateLimit(limiter, '203.0.113.1')).resolves.toEqual({
			allowed: true,
			retryAfterSeconds: 0
		});
		expect(limiter.limit).toHaveBeenCalledWith({ key: '203.0.113.1' });
	});

	it('rejects with a retry-after of one period when over the limit', async () => {
		const limiter: RateLimiter = { limit: async () => ({ success: false }) };
		await expect(checkRateLimit(limiter, 'ip')).resolves.toEqual({
			allowed: false,
			retryAfterSeconds: RATE_LIMIT_PERIOD_SECONDS
		});
	});

	it('fails open when the binding is missing', async () => {
		await expect(checkRateLimit(undefined, 'ip')).resolves.toEqual({
			allowed: true,
			retryAfterSeconds: 0
		});
	});

	it('fails open when the limiter throws', async () => {
		const error = vi.spyOn(console, 'error').mockImplementation(() => {});
		const limiter: RateLimiter = {
			limit: async () => {
				throw new Error('boom');
			}
		};
		await expect(checkRateLimit(limiter, 'ip')).resolves.toEqual({
			allowed: true,
			retryAfterSeconds: 0
		});
		error.mockRestore();
	});
});

describe('rateLimitResponse', () => {
	const request = (ip?: string) =>
		new Request('https://example.test/auth/login', {
			method: 'POST',
			headers: ip ? { 'cf-connecting-ip': ip } : {}
		});

	it('returns nothing while under the limit, keyed by the client IP', async () => {
		const limit = vi.fn(async () => ({ success: true }));
		expect(await rateLimitResponse({ limit }, request('203.0.113.1'))).toBeNull();
		expect(limit).toHaveBeenCalledWith({ key: '203.0.113.1' });
	});

	it('answers 429 with retry-after when over the limit', async () => {
		const limit = vi.fn(async () => ({ success: false }));
		const response = await rateLimitResponse({ limit }, request());
		expect(limit).toHaveBeenCalledWith({ key: 'unknown' });
		expect(response?.status).toBe(429);
		expect(response?.headers.get('retry-after')).toBe('60');
	});
});
