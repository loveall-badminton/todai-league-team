import { beforeEach, describe, expect, test, vi } from 'vitest';
import * as v from 'valibot';
import type { MatchState } from '#lib/domain/types.ts';
import { createLiveUpdatedMessage, type LiveTopic } from '#lib/realtime/channels.ts';
import { matchScopesForRubbers } from '#lib/realtime/cacheScopes.ts';
import {
	EntryCacheStore,
	handleEntryCacheRequest,
	invalidationsForMessage,
	type EntryCacheStorage
} from '../../../workers/realtime/src/entryCacheStore';

const mockGetRequestEvent = vi.hoisted(() => vi.fn());
const mockEnv = vi.hoisted(() => ({}) as { LIVE_BOARD?: unknown });
const mockWaitUntil = vi.hoisted(() => ({
	current: ((promise: Promise<unknown>) => void promise) as (promise: Promise<unknown>) => void
}));
vi.mock('$app/server', () => ({ getRequestEvent: mockGetRequestEvent }));
vi.mock('cloudflare:workers', () => ({
	env: mockEnv,
	waitUntil: (promise: Promise<unknown>) => mockWaitUntil.current(promise)
}));

import { createLayeredJsonCache } from './layeredCache';

/**
 * layeredCache(Worker 側)と EntryCacheStore(LiveBoard DO 側)を、DO の fetch だけ
 * 差し替えて実物同士でつないだテスト。broadcast による失効から再取得までの一連の流れで
 * 「古い値が返らない」「無関係なエントリは残る」ことを確かめる。
 */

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

const TieSchema = v.object({
	tieId: v.string(),
	points: v.number(),
	rubbers: v.array(v.object({ matchId: v.nullable(v.string()) }))
});
const ScheduleSchema = v.array(v.object({ tieId: v.string(), status: v.string() }));

// DB の代わり
const db = {
	points: new Map<string, number>(),
	tieMatches: new Map<string, (string | null)[]>([
		['tie-1', ['m1', 'm2']],
		['tie-2', ['m3', 'm4']]
	]),
	status: 'scheduled'
};

let store: EntryCacheStore;
let pending: Promise<unknown>[];

function setupPlatform() {
	store = new EntryCacheStore(new MemoryStorage());
	pending = [];
	const fetch = vi.fn((input: string, init?: RequestInit) =>
		handleEntryCacheRequest(store, new Request(input, init)).then(
			(res) => res ?? new Response('Not found', { status: 404 })
		)
	);
	mockGetRequestEvent.mockReturnValue({
		url: new URL('https://example.com/'),
		request: new Request('https://example.com/')
	});
	mockEnv.LIVE_BOARD = { getByName: () => ({ fetch }) };
	mockWaitUntil.current = (p) => {
		pending.push(p);
	};
	vi.stubGlobal('caches', undefined);
}

async function flush() {
	await Promise.all(pending);
	pending = [];
}

async function broadcast(topics: LiveTopic[], matchId?: string) {
	const data = matchId ? { score: { state: { matchId } as MatchState } } : undefined;
	await store.invalidate(invalidationsForMessage(createLiveUpdatedMessage(topics, data)));
}

const tieCache = createLayeredJsonCache({
	namespace: 'it-tie',
	version: 1,
	schema: TieSchema,
	ttlSeconds: 10,
	invalidateOn: ['score', 'schedule']
});
const scheduleCache = createLayeredJsonCache({
	namespace: 'it-schedule',
	version: 1,
	schema: ScheduleSchema,
	ttlSeconds: 15,
	invalidateOn: ['schedule', 'standings', 'finals']
});

const computeTie = vi.fn(async (tieId: string) => {
	const matchIds = db.tieMatches.get(tieId) ?? [];
	const points = matchIds.reduce((sum, id) => sum + (id ? (db.points.get(id) ?? 0) : 0), 0);
	return { tieId, points, rubbers: matchIds.map((matchId) => ({ matchId })) };
});
const computeSchedule = vi.fn(async () => [{ tieId: 'tie-1', status: db.status }]);

async function readTie(tieId: string) {
	const value = await tieCache.remember({ parts: [tieId] }, () => computeTie(tieId), {
		scopesFor: (data) => matchScopesForRubbers(data.rubbers)
	});
	await flush();
	return value;
}
async function readSchedule() {
	const value = await scheduleCache.remember({}, computeSchedule);
	await flush();
	return value;
}

async function score(matchId: string) {
	db.points.set(matchId, (db.points.get(matchId) ?? 0) + 1);
	await broadcast(['score'], matchId);
}

describe('layeredCache + EntryCacheStore', () => {
	beforeEach(() => {
		setupPlatform();
		db.points.clear();
		db.tieMatches.set('tie-1', ['m1', 'm2']);
		db.status = 'scheduled';
		computeTie.mockClear();
		computeSchedule.mockClear();
	});

	test('a point recomputes only the tie that contains the match', async () => {
		await readTie('tie-1');
		await readTie('tie-2');
		await readSchedule();
		expect(computeTie).toHaveBeenCalledTimes(2);
		expect(computeSchedule).toHaveBeenCalledTimes(1);

		await score('m1');

		await expect(readTie('tie-1')).resolves.toMatchObject({ points: 1 });
		await readTie('tie-2');
		await readSchedule();
		expect(computeTie).toHaveBeenCalledTimes(3); // tie-1 だけ再計算
		expect(computeSchedule).toHaveBeenCalledTimes(1); // 進行表は再計算しない
	});

	test('never serves a value older than the latest point, across many points', async () => {
		for (let i = 0; i < 20; i++) {
			await score(i % 2 === 0 ? 'm1' : 'm3');
			const tie1 = await readTie('tie-1');
			const tie2 = await readTie('tie-2');
			expect(tie1.points).toBe(db.points.get('m1') ?? 0);
			expect(tie2.points).toBe(db.points.get('m3') ?? 0);
		}
	});

	test('discards a value computed while its match scored, then recomputes fresh', async () => {
		// 計算の途中で得点が入る(D1 読み込みと broadcast が前後するケース)
		computeTie.mockImplementationOnce(async (tieId) => {
			const stale = { tieId, points: db.points.get('m1') ?? 0, rubbers: [{ matchId: 'm1' }] };
			await score('m1');
			return stale;
		});
		await expect(readTie('tie-1')).resolves.toMatchObject({ points: 0 }); // 呼び出し元には返る
		await expect(readTie('tie-1')).resolves.toMatchObject({ points: 1 }); // キャッシュには残らない
	});

	test('schedule changes recompute every tie and the schedule page', async () => {
		await readTie('tie-1');
		await readTie('tie-2');
		await readSchedule();

		db.status = 'in_progress';
		await broadcast(['schedule', 'standings']);

		await expect(readSchedule()).resolves.toEqual([{ tieId: 'tie-1', status: 'in_progress' }]);
		await readTie('tie-1');
		await readTie('tie-2');
		expect(computeTie).toHaveBeenCalledTimes(4);
	});

	test('a tie whose rubbers lack a match is recomputed on any point, so a newly assigned match is never missed', async () => {
		db.tieMatches.set('tie-1', ['m1', null]);
		await readTie('tie-1');

		// 未割り当てだったルバーに m9 が割り当てられ、broadcast なしで得点が入る
		db.tieMatches.set('tie-1', ['m1', 'm9']);
		await score('m9');

		await expect(readTie('tie-1')).resolves.toMatchObject({ points: 1 });
	});

	test('a score update without a match invalidates every tie', async () => {
		await readTie('tie-1');
		await readTie('tie-2');
		await broadcast(['score']);
		await readTie('tie-1');
		await readTie('tie-2');
		expect(computeTie).toHaveBeenCalledTimes(4);
	});
});
