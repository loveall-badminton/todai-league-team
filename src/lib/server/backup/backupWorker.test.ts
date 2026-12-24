import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	env: { BACKUP_WORKER_URL: '', BACKUP_SECRET: '' } as Record<string, string>,
	waitUntil: vi.fn<(promise: Promise<unknown>) => void>()
}));

vi.mock('$app/env/private', () => ({
	get BACKUP_WORKER_URL() {
		return mocks.env.BACKUP_WORKER_URL;
	},
	get BACKUP_SECRET() {
		return mocks.env.BACKUP_SECRET;
	}
}));
vi.mock('cloudflare:workers', () => ({ waitUntil: mocks.waitUntil }));

import { requestBackup } from './backupWorker';

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
	vi.stubGlobal('fetch', fetchMock);
	mocks.env.BACKUP_WORKER_URL = 'https://backup.example';
	mocks.env.BACKUP_SECRET = 'secret';
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.clearAllMocks();
});

describe('requestBackup', () => {
	test('asks the backup worker with the secret and does not wait for it', async () => {
		fetchMock.mockResolvedValue(new Response(null, { status: 202 }));
		requestBackup();
		expect(mocks.waitUntil).toHaveBeenCalledOnce();
		await mocks.waitUntil.mock.calls[0][0];
		const [url, init] = fetchMock.mock.calls[0];
		expect(url).toBe('https://backup.example/backup-request');
		expect(init?.method).toBe('POST');
		expect(new Headers(init?.headers).get('authorization')).toBe('Bearer secret');
	});

	test('does nothing where the backup worker is not configured (staging, local)', () => {
		mocks.env.BACKUP_WORKER_URL = '';
		requestBackup();
		expect(fetchMock).not.toHaveBeenCalled();
		expect(mocks.waitUntil).not.toHaveBeenCalled();
	});

	test('logs instead of throwing when the backup worker fails', async () => {
		const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
		fetchMock.mockResolvedValueOnce(new Response(null, { status: 500 }));
		requestBackup();
		await mocks.waitUntil.mock.calls[0][0];
		fetchMock.mockRejectedValueOnce(new Error('offline'));
		requestBackup();
		await mocks.waitUntil.mock.calls[1][0];
		expect(consoleError).toHaveBeenCalledTimes(2);
		consoleError.mockRestore();
	});
});
