import { beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	generateEmergencyBackup: vi.fn(),
	readChangeMarker: vi.fn()
}));

vi.mock('cloudflare:workers', () => ({
	DurableObject: class {
		constructor(
			public ctx: unknown,
			public env: unknown
		) {}
	}
}));
vi.mock('./backup', () => ({ generateEmergencyBackup: mocks.generateEmergencyBackup }));
vi.mock('./snapshot', () => ({ readChangeMarker: mocks.readChangeMarker }));

import { BackupScheduler, DEBOUNCE_MS } from './scheduler';

/** Durable Object の storage のうち、使う分だけ */
function fakeStorage() {
	let alarm: number | null = null;
	const values = new Map<string, unknown>();
	return {
		getAlarm: async () => alarm,
		setAlarm: async (at: number) => {
			alarm = at;
		},
		get: async (key: string) => values.get(key),
		put: async (entries: Record<string, unknown>) => {
			for (const [key, value] of Object.entries(entries)) values.set(key, value);
		}
	};
}

let storage: ReturnType<typeof fakeStorage>;
let scheduler: BackupScheduler;
const result = { generatedAt: 't', tournamentId: 'cup', lastEventId: 3, snapshotPath: 'p' };

beforeEach(() => {
	vi.clearAllMocks();
	storage = fakeStorage();
	scheduler = new BackupScheduler({ storage } as never, { DB: 'db' } as never);
	mocks.readChangeMarker.mockResolvedValue('marker-1');
	mocks.generateEmergencyBackup.mockResolvedValue({ ...result, pdfGenerated: false });
});

describe('BackupScheduler', () => {
	test('a request schedules one run after the debounce, and later requests join it', async () => {
		vi.spyOn(Date, 'now').mockReturnValue(1_000);
		const first = await scheduler.request();
		vi.spyOn(Date, 'now').mockReturnValue(5_000);
		const second = await scheduler.request();
		expect(first).toBe(1_000 + DEBOUNCE_MS);
		expect(second).toBe(first);
		vi.restoreAllMocks();
	});

	test('the alarm builds the packet without the PDF and remembers the marker', async () => {
		await scheduler.alarm();
		expect(mocks.generateEmergencyBackup).toHaveBeenCalledWith(expect.anything(), {
			withPdf: false
		});
		expect(await scheduler.status()).toEqual({
			pendingAt: null,
			lastResult: { ...result, pdfGenerated: false }
		});
	});

	test('the check schedules a run only when something changed since the last one', async () => {
		await scheduler.alarm();
		expect(await scheduler.checkForChanges()).toBe(false);
		expect(await storage.getAlarm()).toBeNull();

		mocks.readChangeMarker.mockResolvedValue('marker-2');
		expect(await scheduler.checkForChanges()).toBe(true);
		expect(await storage.getAlarm()).not.toBeNull();
	});

	test('generating now includes the PDF', async () => {
		mocks.generateEmergencyBackup.mockResolvedValue({ ...result, pdfGenerated: true });
		await expect(scheduler.generateNow()).resolves.toMatchObject({ pdfGenerated: true });
		expect(mocks.generateEmergencyBackup).toHaveBeenCalledWith(expect.anything(), {
			withPdf: true
		});
	});

	test('a failed run throws so that the alarm is retried, and keeps the old marker', async () => {
		mocks.generateEmergencyBackup.mockRejectedValue(new Error('D1 is down'));
		await expect(scheduler.alarm()).rejects.toThrow('D1 is down');
		expect(await scheduler.checkForChanges()).toBe(true);
	});
});
