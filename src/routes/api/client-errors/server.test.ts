import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('#lib/server/auth/access.ts', () => ({
	requireUser: () => ({ id: 'user-1', role: 'team' })
}));

const { POST } = await import('./+server');

const report = { kind: 'error', message: 'TypeError: boom', path: '/live', version: '1' };

function post(body: string) {
	const request = new Request('http://localhost/api/client-errors', {
		method: 'POST',
		headers: { 'content-type': 'application/json', 'user-agent': 'test-agent' },
		body
	});
	return POST({ request } as Parameters<typeof POST>[0]);
}

describe('POST /api/client-errors', () => {
	afterEach(() => vi.restoreAllMocks());

	it('logs one JSON line with the user and answers 204', async () => {
		const log = vi.spyOn(console, 'error').mockImplementation(() => {});
		const response = await post(JSON.stringify(report));

		expect(response.status).toBe(204);
		expect(JSON.parse(log.mock.calls[0][0])).toEqual({
			event: 'client_error',
			...report,
			userId: 'user-1',
			role: 'team',
			userAgent: 'test-agent'
		});
	});

	it('rejects broken JSON, a wrong shape and a body that is too large', async () => {
		const log = vi.spyOn(console, 'error').mockImplementation(() => {});

		expect((await post('{')).status).toBe(400);
		expect((await post(JSON.stringify({ ...report, kind: 'other' }))).status).toBe(400);
		expect((await post('x'.repeat(9000))).status).toBe(413);
		expect(log).not.toHaveBeenCalled();
	});
});
