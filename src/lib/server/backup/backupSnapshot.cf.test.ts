/// <reference types="@cloudflare/vitest-plugin/types" />

// 緊急バックアップ(workers/backup)の読み出しが、D1 を何行読むかを本物の D1(workerd)で確かめる。
// 以前は1回の生成で score_events を全行読み、2分ごとの定期生成で D1 の無料枠を使い切った。
import { env } from 'cloudflare:workers';
import { beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { createCfTestDb, type CfTestDb } from '#lib/server/cfTestDb.ts';

const mockState = vi.hoisted(() => ({ db: null as CfTestDb['db'] | null }));

vi.mock('#lib/server/db/request.ts', () => ({
	getRequestDb: () => {
		if (!mockState.db) throw new Error('test db is not initialized');
		return mockState.db;
	}
}));

import { createMatchWithPlayers } from '#lib/server/repositories/matchRepository.ts';
import { createTournament } from '#lib/server/repositories/tournamentRepository.ts';
import {
	backupDb,
	collectSnapshot,
	lastEventIdQuery,
	readChangeMarker,
	recentEventsQuery
} from '../../../../workers/backup/src/snapshot';

let cfTestDb: CfTestDb;
const now = '2026-06-15T01:00:00.000Z';

beforeAll(() => {
	cfTestDb = createCfTestDb(env.DB);
});

beforeEach(async () => {
	mockState.db = cfTestDb.db;
	await cfTestDb.reset();
});

async function seedMatch(tournamentId: string) {
	return createMatchWithPlayers({
		tournamentId,
		courtId: null,
		discipline: 'MS',
		rubberId: null,
		players: [
			{ side: 'A', order: 1, name: 'A1', teamName: 'A大学' },
			{ side: 'B', order: 1, name: 'B1', teamName: 'B大学' }
		],
		now
	} as Parameters<typeof createMatchWithPlayers>[0]);
}

/** 試合に rally_won を count 件入れる */
async function seedEvents(matchId: string, count: number) {
	const insert = env.DB.prepare(
		`INSERT INTO score_events (id, match_id, seq_no, event_type, side, game_no,
		   score_a_after, score_b_after, idempotency_key, created_at)
		 VALUES (?, ?, ?, 'rally_won', 'A', 1, ?, 0, ?, ?)`
	);
	const statements = Array.from({ length: count }, (_, i) =>
		insert.bind(crypto.randomUUID(), matchId, i + 1, i + 1, crypto.randomUUID(), now)
	);
	for (let i = 0; i < statements.length; i += 500) {
		await env.DB.batch(statements.slice(i, i + 500));
	}
}

/** クエリをそのまま D1 で実行して、読んだ行数(meta.rows_read)も返す */
async function runWithMeta<T>(query: { toSQL(): { sql: string; params: unknown[] } }) {
	const { sql, params } = query.toSQL();
	return env.DB.prepare(sql)
		.bind(...params)
		.all<T>();
}

/** 前の大会(番号が小さい)と今の大会に、合わせて 3,000 件のイベントを入れる */
async function seedTwoTournaments() {
	const old = await createTournament({
		name: 'Old',
		venue: null,
		startsAt: now,
		endsAt: null,
		now
	});
	await seedEvents(await seedMatch(old), 1_000);
	const current = await createTournament({
		name: 'Cup',
		venue: null,
		startsAt: now,
		endsAt: null,
		now
	});
	for (let i = 0; i < 4; i++) await seedEvents(await seedMatch(current), 500);
	return { old, current };
}

describe('backup snapshot reads', () => {
	test('the recent events read about the 500 rows they return, not the whole table', async () => {
		const { current } = await seedTwoTournaments();
		const result = await runWithMeta<{ global_id: number }>(
			recentEventsQuery(backupDb(env.DB), current)
		);
		expect(result.results).toHaveLength(500);
		// 返した 500 行と、それぞれの大会を確かめる matches の 500 行
		expect(result.meta.rows_read).toBeLessThanOrEqual(1_100);
	});

	test('the last event number reads a few rows and stays within the tournament', async () => {
		const { old, current } = await seedTwoTournaments();
		const last = await lastEventIdQuery(backupDb(env.DB), current);
		const max = await env.DB.prepare('SELECT MAX(rowid) AS id FROM score_events').first<{
			id: number;
		}>();
		expect(last[0]?.id).toBe(max?.id);

		const result = await runWithMeta(lastEventIdQuery(backupDb(env.DB), current));
		expect(result.meta.rows_read).toBeLessThanOrEqual(5);

		// 前の大会の番号は、後の大会のイベントを飛ばして探す(前の大会は今は使わないので遅くてよい)
		const oldLast = await lastEventIdQuery(backupDb(env.DB), old);
		expect(oldLast[0]?.id).toBe(1_000);
	});

	test('the change marker moves when a point is recorded', async () => {
		const { current } = await seedTwoTournaments();
		const before = await readChangeMarker(env.DB);
		expect(await readChangeMarker(env.DB)).toBe(before);
		await seedEvents(await seedMatch(current), 1);
		expect(await readChangeMarker(env.DB)).not.toBe(before);
	});

	test('the whole snapshot still has the recent events and the last event number', async () => {
		const { current } = await seedTwoTournaments();
		const snapshot = await collectSnapshot(env.DB, current);
		expect(snapshot.recentEvents).toHaveLength(500);
		expect(snapshot.lastEventId).toBe(3_000);
		// 古い順に並べ直してある
		expect(snapshot.recentEvents[0].global_id).toBe(2_501);

		// 今の大会のものだけ、パケットの形(snake_case)で入っている
		expect(snapshot.tournamentName).toBe('Cup');
		expect(snapshot.matches).toHaveLength(4);
		expect(snapshot.matches[0]).toMatchObject({ discipline: 'MS', court_name: null });
		expect(snapshot.matchSidePlayers.filter((p) => p.side === 'A').map((p) => p.name)).toEqual([
			'A1',
			'A1',
			'A1',
			'A1'
		]);
		// 終わっていない試合のイベントは全部(スコアシートの点数推移に使う)
		expect(snapshot.scoreEvents).toHaveLength(2_000);
		expect(snapshot.scoreEvents[0]).toMatchObject({ seq_no: 1, event_type: 'rally_won' });
	});
});
