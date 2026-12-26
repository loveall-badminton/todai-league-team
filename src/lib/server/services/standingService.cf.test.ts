/// <reference types="@cloudflare/vitest-plugin/types" />

// 予選リーグの順位を、マイグレーションを当てた本物の D1(workerd)から読んで計算する。
import { env } from 'cloudflare:workers';
import { beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { createCfTestDb, type CfTestDb } from '#lib/server/cfTestDb.ts';
import { rubbers, ties } from '#lib/server/db/schema.ts';

const mockState = vi.hoisted(() => ({
	db: null as CfTestDb['db'] | null
}));

vi.mock('#lib/server/db/request.ts', () => ({
	getRequestDb: () => {
		if (!mockState.db) throw new Error('test db is not initialized');
		return mockState.db;
	}
}));

import { createTeam, updateTeam } from '#lib/server/repositories/teamRepository.ts';
import { createMatchWithPlayers } from '#lib/server/repositories/matchRepository.ts';
import { createTournament } from '#lib/server/repositories/tournamentRepository.ts';
import { matches } from '#lib/server/db/schema.ts';
import { createTieWithRubbers } from './tieService';
import { calculateAllGroupStandings, calculateGroupStandings } from './standingService';

let cfTestDb: CfTestDb;
const now = '2026-06-15T01:00:00.000Z';

beforeAll(() => {
	cfTestDb = createCfTestDb(env.DB);
});

beforeEach(async () => {
	mockState.db = cfTestDb.db;
	await cfTestDb.reset();
});

async function playTie(params: {
	tournamentId: string;
	tieCode: string;
	phase: 'group_a' | 'group_b' | 'semifinal';
	teamAId: string;
	teamBId: string;
	rubbersWonByA: number;
}) {
	const db = cfTestDb.db;
	const tieId = await createTieWithRubbers({
		tieCode: params.tieCode,
		phase: params.phase,
		groupCode: params.phase === 'group_a' ? 'A' : params.phase === 'group_b' ? 'B' : null,
		teamAId: params.teamAId,
		teamBId: params.teamBId,
		scoringRuleId: 'GROUP_15',
		now
	});
	const rubberRows = await db.select().from(rubbers).where(eq(rubbers.tieId, tieId));
	for (const [index, rubber] of rubberRows.entries()) {
		const winnerSide = index < params.rubbersWonByA ? 'A' : 'B';
		const matchId = await createMatchWithPlayers({
			tournamentId: params.tournamentId,
			courtId: null,
			discipline: 'MD',
			eventName: 'E',
			category: 'C',
			roundName: 'R',
			players: [
				{ side: 'A', order: 1, name: 'a1', teamName: null },
				{ side: 'B', order: 1, name: 'b1', teamName: null }
			],
			now
		});
		await db
			.update(matches)
			.set(winnerSide === 'A' ? { gamesWonA: 2, gamesWonB: 1 } : { gamesWonA: 0, gamesWonB: 2 })
			.where(eq(matches.id, matchId));
		await db.update(rubbers).set({ matchId, winnerSide }).where(eq(rubbers.id, rubber.id));
	}
	// 対抗戦の勝ちは、結果の確定で ties.winner_team_id に入る
	const winnerTeamId = params.rubbersWonByA >= 3 ? params.teamAId : params.teamBId;
	await db.update(ties).set({ winnerTeamId }).where(eq(ties.id, tieId));
	return tieId;
}

describe('calculateAllGroupStandings', () => {
	test('counts the group ties of each group from rubbers and match games', async () => {
		const tournamentId = await createTournament({
			name: 'T',
			venue: null,
			startsAt: null,
			endsAt: null,
			now
		});
		const a1 = await createTeam({ name: 'A1', groupCode: 'A', displayOrder: 0, now });
		const a2 = await createTeam({ name: 'A2', groupCode: 'A', displayOrder: 1, now });
		await createTeam({ name: 'A3', groupCode: 'A', displayOrder: 2, now });
		const withdrawn = await createTeam({ name: 'A4', groupCode: 'A', displayOrder: 3, now });
		await updateTeam({ id: withdrawn, name: 'A4', groupCode: 'A', status: 'withdrawn', now });
		const b1 = await createTeam({ name: 'B1', groupCode: 'B', now });
		const b2 = await createTeam({ name: 'B2', groupCode: 'B', now });

		await playTie({
			tournamentId,
			tieCode: 'A-1',
			phase: 'group_a',
			teamAId: a1,
			teamBId: a2,
			rubbersWonByA: 3
		});
		await playTie({
			tournamentId,
			tieCode: 'B-1',
			phase: 'group_b',
			teamAId: b1,
			teamBId: b2,
			rubbersWonByA: 1
		});
		// 決勝トーナメントの対戦は予選の順位に入れない
		await playTie({
			tournamentId,
			tieCode: 'SF-1',
			phase: 'semifinal',
			teamAId: a2,
			teamBId: b1,
			rubbersWonByA: 5
		});

		const standings = await calculateAllGroupStandings();

		expect(
			standings.A.map((row) => [row.teamName, row.teamMatchesWon, row.rubbersWon, row.gamesWon])
		).toEqual([
			// 3 種目を 2-1 で、2 種目を 0-2 で: ゲームは 3×2 = 6 取り、3 + 2×2 = 7 落とす
			['A1', 1, 3, 6],
			['A2', 0, 2, 7],
			['A3', 0, 0, 0]
		]);
		expect(standings.A[0]).toMatchObject({ rank: 1, teamMatchesLost: 0, gamesLost: 7 });
		expect(standings.B.map((row) => [row.teamName, row.teamMatchesWon, row.rubbersWon])).toEqual([
			['B2', 1, 4],
			['B1', 0, 1]
		]);
		expect(await calculateGroupStandings('B')).toEqual(standings.B);
	});

	test('returns empty standings when there are no teams', async () => {
		expect(await calculateAllGroupStandings()).toEqual({ A: [], B: [] });
	});
});
