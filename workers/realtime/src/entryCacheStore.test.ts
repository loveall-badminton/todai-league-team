import { describe, expect, it, vi } from 'vitest';
import type { LiveUpdatedMessage } from '../../../src/lib/realtime/channels.ts';
import type { MatchState } from '../../../src/lib/domain/types.ts';
import {
	ENTRY_KEY_PREFIX,
	EntryCacheStore,
	LOG_KEY,
	MARK_RETENTION_MS,
	applyInvalidations,
	emptyLog,
	handleEntryCacheRequest,
	invalidationsForMessage,
	isEntryStale,
	type EntryCacheStorage,
	type EntryCacheStoreOptions,
	type EntryPutInput,
	type StoredEntry,
	type TopicInvalidation
} from './entryCacheStore';

class MemoryStorage implements EntryCacheStorage {
	map = new Map<string, unknown>();
	async get<T>(key: string) {
		return structuredClone(this.map.get(key)) as T | undefined;
	}
	async put<T>(key: string, value: T) {
		this.map.set(key, structuredClone(value));
	}
	async delete(key: string) {
		return this.map.delete(key);
	}
}

// 待つ動きは専用の describe で確かめる。ほかのテストは読み込みごとに計算させる
const NO_WAIT: EntryCacheStoreOptions = { coalesceWaitMs: 0 };

function setup(start = 1_000_000, options: EntryCacheStoreOptions = NO_WAIT) {
	const storage = new MemoryStorage();
	let now = start;
	const clock = {
		now: () => now,
		advance: (ms: number) => {
			now += ms;
		}
	};
	const onError = vi.fn();
	const store = new EntryCacheStore(storage, clock.now, onError, options);
	return { storage, clock, store, onError };
}

const SCORE_M1: TopicInvalidation[] = [{ topic: 'score', scopes: ['match:m1'] }];
const SCORE_M2: TopicInvalidation[] = [{ topic: 'score', scopes: ['match:m2'] }];
const SCORE_ALL: TopicInvalidation[] = [{ topic: 'score', scopes: null }];
const SCHEDULE_ALL: TopicInvalidation[] = [{ topic: 'schedule', scopes: null }];

// 実際のキャッシュ定義と同じ形
const tieDetail = (key: string, matchIds: string[] | null, version: number): EntryPutInput => ({
	key,
	data: { key },
	ttlMs: 10_000,
	topics: ['score', 'schedule'],
	scopes: matchIds === null ? null : matchIds.map((id) => `match:${id}`),
	version
});
const schedulePage = (version: number): EntryPutInput => ({
	key: 'schedule-page',
	data: ['tie-1'],
	ttlMs: 15_000,
	topics: ['schedule', 'standings', 'finals'],
	scopes: null,
	version
});

async function putFresh(store: EntryCacheStore, make: (version: number) => EntryPutInput) {
	const miss = await store.get(make(0).key);
	expect(miss.hit).toBe(false);
	return store.put(make(miss.version));
}

describe('EntryCacheStore: 取得と保存', () => {
	it('starts empty at version 0 and returns stored data on the next get', async () => {
		const { store } = setup();
		await expect(store.get('k')).resolves.toEqual({ hit: false, version: 0 });

		await expect(store.put(tieDetail('k', ['m1'], 0))).resolves.toBe('stored');
		await expect(store.get('k')).resolves.toEqual({ hit: true, data: { key: 'k' }, version: 0 });
	});

	it('expires entries after their TTL and deletes them from storage', async () => {
		const { store, storage, clock } = setup();
		await store.put(tieDetail('k', ['m1'], 0));
		clock.advance(9_999);
		expect((await store.get('k')).hit).toBe(true);
		clock.advance(1);
		expect((await store.get('k')).hit).toBe(false);
		await vi.waitFor(() => expect(storage.map.has(ENTRY_KEY_PREFIX + 'k')).toBe(false));
	});
});

describe('EntryCacheStore: スコア更新は該当する試合のエントリだけを失効させる', () => {
	it('keeps entries of other matches and topics when one match scores', async () => {
		const { store } = setup();
		await putFresh(store, (v) => tieDetail('tie-1', ['m1', 'm3'], v));
		await putFresh(store, (v) => tieDetail('tie-2', ['m2', 'm4'], v));
		await putFresh(store, schedulePage);

		await store.invalidate(SCORE_M1);

		expect((await store.get('tie-1')).hit).toBe(false);
		expect((await store.get('tie-2')).hit).toBe(true);
		// schedule-page は score を購読していないので残る(以前はここも全部消えていた)
		expect((await store.get('schedule-page')).hit).toBe(true);
	});

	it('invalidates entries that depend on every match (scopes null) on any score update', async () => {
		const { store } = setup();
		await putFresh(store, (v) => tieDetail('pending-tie', null, v));
		await store.invalidate(SCORE_M2);
		expect((await store.get('pending-tie')).hit).toBe(false);
	});

	it('invalidates every score entry when the score update has no target', async () => {
		const { store } = setup();
		await putFresh(store, (v) => tieDetail('tie-1', ['m1'], v));
		await putFresh(store, (v) => tieDetail('tie-2', ['m2'], v));
		await store.invalidate(SCORE_ALL);
		expect((await store.get('tie-1')).hit).toBe(false);
		expect((await store.get('tie-2')).hit).toBe(false);
	});

	it('invalidates all entries subscribed to a non-score topic regardless of their scopes', async () => {
		const { store } = setup();
		await putFresh(store, (v) => tieDetail('tie-1', ['m1'], v));
		await putFresh(store, schedulePage);
		await store.invalidate(SCHEDULE_ALL);
		expect((await store.get('tie-1')).hit).toBe(false);
		expect((await store.get('schedule-page')).hit).toBe(false);
	});

	it('serves recomputed entries again after an invalidation', async () => {
		const { store } = setup();
		await putFresh(store, (v) => tieDetail('tie-1', ['m1'], v));
		await store.invalidate(SCORE_M1);
		await expect(putFresh(store, (v) => tieDetail('tie-1', ['m1'], v))).resolves.toBe('stored');
		expect((await store.get('tie-1')).hit).toBe(true);
	});
});

describe('EntryCacheStore: 計算中に失効が走った結果は保存しない', () => {
	it('rejects a put when the entry’s own match scored after the get', async () => {
		const { store } = setup();
		const { version } = await store.get('tie-1');
		await store.invalidate(SCORE_M1); // 計算中に m1 に得点
		await expect(store.put(tieDetail('tie-1', ['m1'], version))).resolves.toBe('stale');
		expect((await store.get('tie-1')).hit).toBe(false);
	});

	it('accepts a put when only unrelated matches or topics changed during computation', async () => {
		const { store } = setup();
		const { version } = await store.get('tie-1');
		await store.invalidate(SCORE_M2);
		await store.invalidate([{ topic: 'standings', scopes: null }]);
		await expect(store.put(tieDetail('tie-1', ['m1'], version))).resolves.toBe('stored');
		await expect(store.put(schedulePage(version))).resolves.toBe('stale'); // standings を購読
	});

	it('rejects a put for an entry depending on every match when any match scored', async () => {
		const { store } = setup();
		const { version } = await store.get('pending');
		await store.invalidate(SCORE_M2);
		await expect(store.put(tieDetail('pending', null, version))).resolves.toBe('stale');
	});

	it('rejects a put from a version the store has never issued (e.g. storage was reset)', async () => {
		const { store } = setup();
		await expect(store.put(tieDetail('tie-1', ['m1'], 5))).resolves.toBe('stale');
	});

	it('does not let a late put override a newer invalidation (out-of-order arrival)', async () => {
		const { store } = setup();
		const early = await store.get('tie-1'); // 古い計算が開始
		await store.invalidate(SCORE_M1);
		const late = await store.get('tie-1'); // 新しい計算が開始
		await expect(store.put(tieDetail('tie-1', ['m1'], late.version))).resolves.toBe('stored');
		await expect(store.put(tieDetail('tie-1', ['m1'], early.version))).resolves.toBe('stale');
		expect(await store.get('tie-1')).toMatchObject({ hit: true });
	});
});

describe('EntryCacheStore: 失効直後に同時に来た読み込みは、最初の 1 件だけが計算する', () => {
	const coalescing = () => setup(1_000_000, { coalesceWaitMs: 2_000 });

	it('makes later readers wait for the first reader to store its result', async () => {
		const { store } = coalescing();
		const first = await store.get('schedule-page');
		expect(first.hit).toBe(false);

		const second = store.get('schedule-page');
		const third = store.get('schedule-page');
		await store.put(schedulePage(first.version));

		await expect(second).resolves.toMatchObject({ hit: true, data: ['tie-1'] });
		await expect(third).resolves.toMatchObject({ hit: true, data: ['tie-1'] });
	});

	it('lets a waiting reader compute when the stored result was already stale', async () => {
		const { store } = coalescing();
		const first = await store.get('schedule-page');
		const second = store.get('schedule-page');
		await store.invalidate(SCHEDULE_ALL);
		await expect(store.put(schedulePage(first.version))).resolves.toBe('stale');

		const retried = await second;
		expect(retried.hit).toBe(false);
		await expect(store.put(schedulePage(retried.version))).resolves.toBe('stored');
	});

	it('stops waiting when the first reader never stores a result', async () => {
		vi.useFakeTimers();
		try {
			const { store } = coalescing();
			await store.get('schedule-page');
			const second = store.get('schedule-page');
			await vi.advanceTimersByTimeAsync(2_000);
			await expect(second).resolves.toMatchObject({ hit: false });
		} finally {
			vi.useRealTimers();
		}
	});

	it('does not wait on a computation that started too long ago', async () => {
		const { store, clock } = coalescing();
		await store.get('schedule-page');
		clock.advance(2_000);
		await expect(store.get('schedule-page')).resolves.toMatchObject({ hit: false });
	});

	it('does not make readers of other keys wait', async () => {
		const { store } = coalescing();
		await store.get('schedule-page');
		await expect(store.get('standings-page')).resolves.toMatchObject({ hit: false });
	});
});

describe('EntryCacheStore: hibernation(メモリ消失)からの復帰', () => {
	it('restores entries and the invalidation log from storage', async () => {
		const { storage, clock, store } = setup();
		await putFresh(store, (v) => tieDetail('tie-1', ['m1'], v));
		await putFresh(store, (v) => tieDetail('tie-2', ['m2'], v));
		await store.invalidate(SCORE_M1);

		const revived = new EntryCacheStore(storage, clock.now, undefined, NO_WAIT);
		expect((await revived.get('tie-1')).hit).toBe(false);
		expect((await revived.get('tie-2')).hit).toBe(true);

		// version も復元されている(古い計算の PUT を拒否できる)
		const { version } = await revived.get('tie-1');
		expect(version).toBe(1);
	});

	it('detects entries invalidated before hibernation even when only storage has them', async () => {
		const { storage, clock, store } = setup();
		const { version } = await store.get('tie-1');
		await store.put(tieDetail('tie-1', ['m1'], version));
		const revived = new EntryCacheStore(storage, clock.now, undefined, NO_WAIT);
		await revived.invalidate(SCORE_M1);
		expect((await revived.get('tie-1')).hit).toBe(false);
	});

	it('treats entries written by the old epoch-based format as stale', async () => {
		const { storage, store } = setup();
		storage.map.set(ENTRY_KEY_PREFIX + 'legacy', {
			data: 1,
			expiresAt: Number.MAX_SAFE_INTEGER,
			topics: ['score'],
			epoch: 3
		});
		expect((await store.get('legacy')).hit).toBe(false);
	});

	it('ignores a malformed invalidation log in storage', async () => {
		const { storage, clock } = setup();
		storage.map.set(LOG_KEY, { epoch: 7 });
		const store = new EntryCacheStore(storage, clock.now, undefined, NO_WAIT);
		await expect(store.get('k')).resolves.toEqual({ hit: false, version: 0 });
	});

	it('does not lose an invalidation that runs while the log is still loading', async () => {
		const { storage, clock } = setup();
		const store = new EntryCacheStore(storage, clock.now, undefined, NO_WAIT);
		await store.put(tieDetail('tie-1', ['m1'], 0));
		const revived = new EntryCacheStore(storage, clock.now, undefined, NO_WAIT);
		await Promise.all([revived.get('tie-1'), revived.invalidate(SCORE_M1)]);
		expect((await revived.get('tie-1')).hit).toBe(false);
	});
});

describe('applyInvalidations / isEntryStale', () => {
	const entry = (overrides: Partial<StoredEntry> = {}): StoredEntry => ({
		data: null,
		expiresAt: Number.MAX_SAFE_INTEGER,
		topics: ['score'],
		scopes: ['match:m1'],
		version: 0,
		...overrides
	});

	it('does not change the log when there is nothing to invalidate', () => {
		const log = emptyLog();
		expect(applyInvalidations(log, [], 0)).toBe(log);
	});

	it('folds marks older than the retention window into the floor', () => {
		let log = applyInvalidations(emptyLog(), SCORE_M1, 0); // version 1
		log = applyInvalidations(log, SCORE_M2, MARK_RETENTION_MS + 1); // version 2, m1 の記録を刈る
		expect(log.marks['score#match:m1']).toBeUndefined();
		expect(log.floor).toBe(1);
		// 刈った失効より前に計算されたエントリは、記録が無くても古いと判定される
		expect(isEntryStale(entry({ version: 0 }), log, MARK_RETENTION_MS + 1)).toBe(true);
		expect(isEntryStale(entry({ version: 1 }), log, MARK_RETENTION_MS + 1)).toBe(false);
	});

	it('keeps memory bounded by pruning on later invalidations', () => {
		let log = emptyLog();
		for (let i = 0; i < 1000; i++) {
			log = applyInvalidations(log, [{ topic: 'score', scopes: [`match:${i}`] }], i * 60_000);
		}
		expect(Object.keys(log.marks).length).toBeLessThan(30);
	});
});

describe('invalidationsForMessage', () => {
	const state = { matchId: 'm1' } as MatchState;
	const message = (overrides: Partial<LiveUpdatedMessage>): LiveUpdatedMessage => ({
		type: 'updated',
		topics: ['score'],
		at: '2026-01-01T00:00:00.000Z',
		...overrides
	});

	it('scopes score updates that carry a match state to that match', () => {
		expect(invalidationsForMessage(message({ data: { score: { state } } }))).toEqual([
			{ topic: 'score', scopes: ['match:m1'] }
		]);
	});

	it('falls back to invalidating everything for score updates without a match', () => {
		expect(invalidationsForMessage(message({}))).toEqual([{ topic: 'score', scopes: null }]);
	});

	it('never scopes non-score topics, even when they carry tie ids', () => {
		expect(
			invalidationsForMessage(
				message({
					topics: ['schedule', 'standings'],
					data: { schedule: { tieIds: ['tie-1'] }, standings: { tieIds: ['tie-1'] } }
				})
			)
		).toEqual([
			{ topic: 'schedule', scopes: null },
			{ topic: 'standings', scopes: null }
		]);
	});
});

describe('handleEntryCacheRequest', () => {
	const url = 'https://live-board.internal/cache/entry';

	it('answers get misses with 404 and the current version', async () => {
		const { store } = setup();
		const res = await handleEntryCacheRequest(store, new Request(`${url}?key=k`));
		expect(res?.status).toBe(404);
		await expect(res?.json()).resolves.toEqual({ ok: false, version: 0 });
	});

	it('requires a key', async () => {
		const { store } = setup();
		expect((await handleEntryCacheRequest(store, new Request(url)))?.status).toBe(400);
	});

	it('stores valid puts and rejects stale ones with 409', async () => {
		const { store } = setup();
		const put = (body: unknown) =>
			handleEntryCacheRequest(
				store,
				new Request(url, { method: 'PUT', body: JSON.stringify(body) })
			);

		expect((await put(tieDetail('k', ['m1'], 0)))?.status).toBe(200);
		const hit = await handleEntryCacheRequest(store, new Request(`${url}?key=k`));
		await expect(hit?.json()).resolves.toEqual({ ok: true, data: { key: 'k' }, version: 0 });

		await store.invalidate(SCORE_M1);
		expect((await put(tieDetail('k', ['m1'], 0)))?.status).toBe(409);
	});

	it('treats an omitted scopes field as depending on everything', async () => {
		const { store } = setup();
		const body = { key: 'k', data: 1, ttlMs: 5_000, topics: ['score'], version: 0 };
		await handleEntryCacheRequest(
			store,
			new Request(url, { method: 'PUT', body: JSON.stringify(body) })
		);
		await store.invalidate(SCORE_M2);
		expect((await store.get('k')).hit).toBe(false);
	});

	it('rejects invalid payloads, including the old epoch-only format', async () => {
		const { store } = setup();
		const put = (body: string) =>
			handleEntryCacheRequest(store, new Request(url, { method: 'PUT', body }));
		expect((await put('not json'))?.status).toBe(400);
		const legacy = { key: 'k', data: 1, ttlMs: 5_000, topics: ['score'], epoch: 0 };
		expect((await put(JSON.stringify(legacy)))?.status).toBe(400);
	});

	it('returns null for other methods', async () => {
		const { store } = setup();
		expect(await handleEntryCacheRequest(store, new Request(url, { method: 'POST' }))).toBeNull();
	});
});

describe('EntryCacheStore: storage errors', () => {
	it('reports persistence failures without throwing', async () => {
		const storage = new MemoryStorage();
		storage.put = vi.fn(async () => {
			throw new Error('disk full');
		});
		const onError = vi.fn();
		const store = new EntryCacheStore(storage, () => 0, onError);
		await expect(store.put(tieDetail('k', ['m1'], 0))).resolves.toBe('stored');
		await store.invalidate(SCORE_M1);
		await vi.waitFor(() => expect(onError).toHaveBeenCalledTimes(2));
	});
});
