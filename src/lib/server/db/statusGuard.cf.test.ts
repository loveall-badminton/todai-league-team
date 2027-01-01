import { env } from 'cloudflare:workers';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { createCfTestDb, type CfTestDb } from '#lib/server/cfTestDb.ts';
import { lineupSubmissions, ties } from '#lib/server/db/schema.ts';
import { createTeam } from '#lib/server/repositories/teamRepository.ts';
import { createTieWithRubbers } from '#lib/server/services/tieService.ts';
import { batchAll } from './utils';
import { STATUS_CONFLICT_MESSAGE, StatusConflictError, expectStatus } from './statusGuard';

const mockState = vi.hoisted(() => ({
	db: null as CfTestDb['db'] | null
}));

vi.mock('#lib/server/db/request.ts', () => ({
	getRequestDb: () => {
		if (!mockState.db) throw new Error('test db is not initialized');
		return mockState.db;
	}
}));

let cfTestDb: CfTestDb;
const now = '2026-06-15T01:00:00.000Z';

beforeAll(() => {
	cfTestDb = createCfTestDb(env.DB);
});

beforeEach(async () => {
	mockState.db = cfTestDb.db;
	await cfTestDb.reset();
});

async function seedTie() {
	const teamA = await createTeam({ name: 'A大学', groupCode: 'A', now });
	const teamB = await createTeam({ name: 'B大学', groupCode: 'A', now });
	const tieId = await createTieWithRubbers({
		tieCode: 'A-1',
		phase: 'group_a',
		groupCode: 'A',
		teamAId: teamA,
		teamBId: teamB,
		scoringRuleId: 'GROUP_15',
		now
	});
	return { tieId, teamA, teamB };
}

const tieRow = (tieId: string) => cfTestDb.db.query.ties.findFirst({ where: eq(ties.id, tieId) });

// 本物の D1 で、状態が読んだときのままなら書き、変わっていたら batch ごと取り消すこと
describe('expectStatus on D1', () => {
	it('lets the batch through while the status is what was read', async () => {
		const { tieId } = await seedTie();
		const db = cfTestDb.db;
		await batchAll(db, [
			expectStatus(db, ties, tieId, 'lineup_pending'),
			db
				.update(ties)
				.set({ status: 'lineup_submitted', venue: 'first_gym' })
				.where(eq(ties.id, tieId))
		]);
		expect(await tieRow(tieId)).toMatchObject({ status: 'lineup_submitted', venue: 'first_gym' });
	});

	it('rolls the whole batch back when another write changed the status first', async () => {
		const { tieId } = await seedTie();
		const db = cfTestDb.db;
		// 読んだのは lineup_pending。そのあと別の操作が先に書いた
		await db.update(ties).set({ status: 'lineup_submitted' }).where(eq(ties.id, tieId));

		const stale = batchAll(db, [
			expectStatus(db, ties, tieId, 'lineup_pending'),
			db.update(ties).set({ status: 'playing', venue: 'second_gym' }).where(eq(ties.id, tieId))
		]);
		await expect(stale).rejects.toBeInstanceOf(StatusConflictError);
		await expect(stale).rejects.toThrow(STATUS_CONFLICT_MESSAGE);
		// 後ろの文も書かれていない
		expect(await tieRow(tieId)).toMatchObject({ status: 'lineup_submitted' });
		expect((await tieRow(tieId))?.venue).not.toBe('second_gym');
	});

	it('names the row that conflicted, also on a table with another unique index', async () => {
		const { tieId, teamA } = await seedTie();
		const db = cfTestDb.db;
		await db.insert(lineupSubmissions).values({
			id: 'sub-a',
			tieId,
			teamId: teamA,
			side: 'A',
			status: 'submitted',
			createdAt: now,
			updatedAt: now
		});
		const stale = batchAll(db, [
			expectStatus(db, ties, tieId, 'lineup_pending'),
			expectStatus(db, lineupSubmissions, 'sub-a', 'draft'),
			db
				.update(lineupSubmissions)
				.set({ status: 'locked' })
				.where(eq(lineupSubmissions.id, 'sub-a'))
		]);
		await expect(stale).rejects.toMatchObject({
			table: 'lineup_submissions',
			id: 'sub-a',
			expected: 'draft'
		});
	});

	it('leaves other failures as they are', async () => {
		const { tieId } = await seedTie();
		const db = cfTestDb.db;
		const broken = batchAll(db, [
			expectStatus(db, ties, tieId, 'lineup_pending'),
			db.insert(lineupSubmissions).values({
				id: 'sub-x',
				tieId: 'no-such-tie',
				teamId: 'no-such-team',
				side: 'A',
				status: 'draft',
				createdAt: now,
				updatedAt: now
			})
		]);
		await expect(broken).rejects.not.toBeInstanceOf(StatusConflictError);
	});
});
