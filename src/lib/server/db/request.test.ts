import { beforeEach, describe, expect, test, vi } from 'vitest';

const mockEnv = vi.hoisted(() => ({}) as { DB?: unknown });
const mockGetDb = vi.hoisted(() => vi.fn());

vi.mock('cloudflare:workers', () => ({
	env: mockEnv
}));

vi.mock('./client', () => ({
	getDb: mockGetDb
}));

import { getRequestDb } from './request';

describe('getRequestDb', () => {
	beforeEach(() => {
		delete mockEnv.DB;
	});

	test('returns DB client when binding is present', () => {
		const db = { $client: {} };
		mockEnv.DB = db;
		mockGetDb.mockReturnValue('db-client');

		expect(getRequestDb()).toBe('db-client');
		expect(mockGetDb).toHaveBeenCalledWith(db);
	});

	test('throws 500 when DB binding is missing', () => {
		try {
			getRequestDb();
		} catch (e) {
			expect(e).toMatchObject({ status: 500, body: { message: 'D1 binding DB is not available' } });
			return;
		}
		throw new Error('expected getRequestDb to throw');
	});
});
