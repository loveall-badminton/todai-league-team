/// <reference types="@cloudflare/vitest-plugin/types" />

// teamRepository と tieRepository を、マイグレーションを当てた本物の D1(workerd)で確かめる。
import { env } from 'cloudflare:workers';
import { beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { createCfTestDb, type CfTestDb } from '#lib/server/cfTestDb.ts';
import { matches, officiatingAssignments, rubbers, ties } from '#lib/server/db/schema.ts';

const mockState = vi.hoisted(() => ({
	db: null as CfTestDb['db'] | null
}));

vi.mock('#lib/server/db/request.ts', () => ({
	getRequestDb: () => {
		if (!mockState.db) throw new Error('test db is not initialized');
		return mockState.db;
	}
}));

import {
	bulkCreateTeamPlayers,
	createTeam,
	createTeamPlayer,
	deleteTeam,
	deleteTeamPlayer,
	getTeam,
	getTeamNamesByIds,
	getTeamWithPlayers,
	importTeamsAndPlayers,
	listAllTeamsWithPlayers,
	listPlayersByIds,
	listPlayersByTeamIds,
	listPlayersForTeam,
	listTeams,
	listTeamsByGroup,
	reorderTeamPlayers,
	reorderTeams,
	updateTeam,
	updateTeamPlayer
} from './teamRepository';
import {
	deleteTie,
	findTieByCode,
	getTieWithRubbers,
	listGroupTies,
	getTieSummary,
	listTies,
	listTiesByIds,
	listTiesForTeam,
	reorderTies,
	updateTieSchedule
} from './tieRepository';
import { createTieWithRubbers } from '#lib/server/services/tieService.ts';
import { createMatchWithPlayers } from './matchRepository';
import { createTournament } from './tournamentRepository';

let cfTestDb: CfTestDb;
const now = '2026-06-15T01:00:00.000Z';
const later = '2026-06-15T02:00:00.000Z';

beforeAll(() => {
	cfTestDb = createCfTestDb(env.DB);
});

beforeEach(async () => {
	mockState.db = cfTestDb.db;
	await cfTestDb.reset();
});

describe('teamRepository', () => {
	test('creates teams and lists them in display order with player counts', async () => {
		const b = await createTeam({ name: 'B大学', groupCode: 'A', displayOrder: 1, now });
		const a = await createTeam({ name: 'A大学', shortName: 'A', groupCode: 'A', now });
		await createTeamPlayer({ teamId: a, name: '選手1', gender: 'female', now });
		await bulkCreateTeamPlayers({
			teamId: a,
			names: ['選手2', '選手3'],
			gender: 'male',
			displayOrderStart: 1,
			now
		});

		const listed = await listTeams();

		expect(listed.map((team) => [team.name, team.playerCount])).toEqual([
			['A大学', 3],
			['B大学', 0]
		]);
		expect(listed[0]).toMatchObject({ id: a, shortName: 'A', groupCode: 'A', status: 'active' });
		expect(listed[1].id).toBe(b);
	});

	test('returns empty lists when there are no teams', async () => {
		expect(await listTeams()).toEqual([]);
		expect(await listTeamsByGroup('A')).toEqual([]);
		expect(await listAllTeamsWithPlayers()).toEqual([]);
		expect(await getTeamNamesByIds([])).toEqual(new Map());
		expect(await listPlayersByIds([])).toEqual([]);
		expect(await bulkCreateTeamPlayers({ teamId: 'x', names: [], displayOrderStart: 0, now })).toBe(
			0
		);
	});

	test('lists only active teams of a group', async () => {
		const a1 = await createTeam({ name: 'A1', groupCode: 'A', now });
		const a2 = await createTeam({ name: 'A2', groupCode: 'A', now });
		await createTeam({ name: 'B1', groupCode: 'B', now });
		await updateTeam({ id: a2, name: 'A2', groupCode: 'A', status: 'withdrawn', now: later });
		await createTeamPlayer({ teamId: a1, name: '選手', now });

		const group = await listTeamsByGroup('A');

		expect(group.map((team) => [team.name, team.playerCount])).toEqual([['A1', 1]]);
	});

	test('updates a team and keeps its display order unless given', async () => {
		const id = await createTeam({ name: '旧名', shortName: '旧', displayOrder: 5, now });

		await updateTeam({ id, name: '新名', groupCode: 'B', now: later });

		expect(await getTeam(id)).toMatchObject({
			name: '新名',
			shortName: null,
			groupCode: 'B',
			displayOrder: 5,
			status: 'active',
			updatedAt: later
		});
		await updateTeam({ id, name: '新名', displayOrder: 2, now: later });
		expect((await getTeam(id))?.displayOrder).toBe(2);
		expect(await getTeam('missing')).toBeNull();
	});

	test('reads a team with its players in order, and players by id', async () => {
		const teamId = await createTeam({ name: 'T', now });
		const second = await createTeamPlayer({ teamId, name: '後', displayOrder: 2, now });
		const first = await createTeamPlayer({ teamId, name: '先', displayOrder: 1, now });

		const withPlayers = await getTeamWithPlayers(teamId);

		expect(withPlayers?.team.name).toBe('T');
		expect(withPlayers?.players.map((player) => player.id)).toEqual([first, second]);
		expect((await listPlayersForTeam(teamId)).map((player) => player.name)).toEqual(['先', '後']);
		expect((await listPlayersByIds([second])).map((player) => player.name)).toEqual(['後']);
		expect(await getTeamWithPlayers('missing')).toBeNull();
	});

	test('updates a player and its status', async () => {
		const teamId = await createTeam({ name: 'T', now });
		const id = await createTeamPlayer({ teamId, name: '選手', displayOrder: 3, now });

		await updateTeamPlayer({
			id,
			name: '選手改',
			gender: 'female',
			status: 'inactive',
			now: later
		});

		const [player] = await listPlayersByIds([id]);
		expect(player).toMatchObject({
			name: '選手改',
			gender: 'female',
			status: 'inactive',
			displayOrder: 3,
			updatedAt: later
		});
		await updateTeamPlayer({
			id,
			name: '選手改',
			gender: 'female',
			status: 'active',
			displayOrder: 0,
			now: later
		});
		expect((await listPlayersByIds([id]))[0].displayOrder).toBe(0);
	});

	test('reorders teams and players by the given order', async () => {
		const x = await createTeam({ name: 'X', now });
		const y = await createTeam({ name: 'Y', now });
		const p1 = await createTeamPlayer({ teamId: x, name: 'P1', now });
		const p2 = await createTeamPlayer({ teamId: x, name: 'P2', now });

		await reorderTeams([y, x], later);
		await reorderTeamPlayers([p2, p1], later);

		expect((await listTeams()).map((team) => team.name)).toEqual(['Y', 'X']);
		expect((await listPlayersForTeam(x)).map((player) => player.name)).toEqual(['P2', 'P1']);
	});

	test('lists all teams with their players, and resolves names by id', async () => {
		const x = await createTeam({ name: 'X', now });
		const y = await createTeam({ name: 'Y', now });
		await createTeamPlayer({ teamId: x, name: 'P1', now });

		const all = await listAllTeamsWithPlayers();

		expect(all.map(({ team, players }) => [team.name, players.length])).toEqual([
			['X', 1],
			['Y', 0]
		]);
		expect(await getTeamNamesByIds([x, y])).toEqual(
			new Map([
				[x, 'X'],
				[y, 'Y']
			])
		);
	});

	test('adds more players at once than one statement can bind', async () => {
		const teamId = await createTeam({ name: 'T', now });
		await createTeamPlayer({ teamId, name: '既存', now });
		// D1 は 1 文に 100 個までしか値を渡せない。30 人 × 8 列 = 240 個
		const names = Array.from({ length: 30 }, (_, i) => `選手${String(i + 1).padStart(2, '0')}`);

		expect(
			await bulkCreateTeamPlayers({ teamId, names, gender: 'female', displayOrderStart: 1, now })
		).toBe(30);

		const players = await listPlayersForTeam(teamId);
		expect(players.map((player) => player.name)).toEqual(['既存', ...names]);
		expect(players.slice(1).every((player) => player.gender === 'female')).toBe(true);
	});

	test('imports new teams and many players in one go', async () => {
		const teamIds = Array.from({ length: 20 }, (_, i) => `import-team-${i}`);
		await importTeamsAndPlayers({
			newTeams: teamIds.map((id, i) => ({ id, name: `チーム${i}`, displayOrder: i })),
			players: teamIds.flatMap((teamId) =>
				Array.from({ length: 8 }, (_, i) => ({
					teamId,
					name: `選手${i}`,
					gender: 'male' as const,
					displayOrder: i
				}))
			),
			now
		});

		const teams = await listTeams();
		expect(teams).toHaveLength(20);
		expect(teams.every((team) => team.playerCount === 8 && team.status === 'active')).toBe(true);
	});

	test('reads the players of several teams at once, in display order', async () => {
		const x = await createTeam({ name: 'X', now });
		const y = await createTeam({ name: 'Y', now });
		const empty = await createTeam({ name: 'Z', now });
		await createTeamPlayer({ teamId: x, name: 'X2', displayOrder: 2, now });
		await createTeamPlayer({ teamId: x, name: 'X1', displayOrder: 1, now });
		await createTeamPlayer({ teamId: y, name: 'Y1', now });

		const players = await listPlayersByTeamIds([x, y, empty]);

		expect([...players].map(([teamId, rows]) => [teamId, rows.map((p) => p.name)])).toEqual([
			[x, ['X1', 'X2']],
			[y, ['Y1']],
			[empty, []]
		]);
		expect(await listPlayersByTeamIds([])).toEqual(new Map());
	});

	test('deletes a player, and a team with its players', async () => {
		const teamId = await createTeam({ name: 'T', now });
		const keep = await createTeamPlayer({ teamId, name: '残す', now });
		const drop = await createTeamPlayer({ teamId, name: '消す', now });

		await deleteTeamPlayer(drop);
		expect((await listPlayersForTeam(teamId)).map((player) => player.id)).toEqual([keep]);

		await deleteTeam(teamId);
		expect(await getTeam(teamId)).toBeNull();
		expect(await listPlayersByIds([keep])).toEqual([]);
	});
});

async function createTie(params: {
	tieCode: string;
	phase?: 'group_a' | 'group_b' | 'semifinal';
	teamAId?: string | null;
	teamBId?: string | null;
	displayOrder?: number;
	scheduledStartAt?: string | null;
}) {
	return createTieWithRubbers({
		tieCode: params.tieCode,
		phase: params.phase ?? 'group_a',
		groupCode: params.phase === 'group_b' ? 'B' : params.phase === 'semifinal' ? null : 'A',
		teamAId: params.teamAId ?? null,
		teamBId: params.teamBId ?? null,
		scoringRuleId: 'GROUP_15',
		displayOrder: params.displayOrder,
		scheduledStartAt: params.scheduledStartAt ?? null,
		now
	});
}

describe('tieRepository', () => {
	test('lists ties with team names, rubber counts and the score from rubber results', async () => {
		const a = await createTeam({ name: 'A大学', groupCode: 'A', now });
		const b = await createTeam({ name: 'B大学', groupCode: 'A', now });
		const tieId = await createTie({ tieCode: 'A-1', teamAId: a, teamBId: b });
		const db = cfTestDb.db;
		const rubberRows = await db.select().from(rubbers).where(eq(rubbers.tieId, tieId));
		for (const rubber of rubberRows.slice(0, 3)) {
			await db.update(rubbers).set({ winnerSide: 'A' }).where(eq(rubbers.id, rubber.id));
		}
		await db.insert(officiatingAssignments).values({
			id: 'assign-1',
			tieId,
			role: 'umpire_team',
			assignedTeamId: b,
			note: '前の試合の負け側',
			createdAt: now,
			updatedAt: now
		});

		const [summary] = await listTies();

		expect(summary).toMatchObject({
			id: tieId,
			teamAName: 'A大学',
			teamBName: 'B大学',
			rubberCount: 5,
			teamScoreA: 3,
			teamScoreB: 0,
			winnerTeamId: a,
			officiatingTeamId: b,
			officiatingTeamName: 'B大学',
			officiatingTeamIds: [b],
			officiatingNote: '前の試合の負け側'
		});
	});

	test('filters ties by phase and by group', async () => {
		await createTie({ tieCode: 'A-1' });
		await createTie({ tieCode: 'B-1', phase: 'group_b' });
		await createTie({ tieCode: 'SF-1', phase: 'semifinal' });

		expect((await listTies('semifinal')).map((tie) => tie.tieCode)).toEqual(['SF-1']);
		// 1 件だけ読んでも、一覧と同じ要約になる
		const [semifinal] = await listTies('semifinal');
		expect(await getTieSummary(semifinal.id)).toEqual(semifinal);
		expect(await getTieSummary('missing')).toBeNull();
		expect((await listTies('group_b')).map((tie) => tie.rubberCount)).toEqual([5]);
		expect((await listGroupTies('A')).map((tie) => tie.tieCode)).toEqual(['A-1']);
		expect((await listGroupTies('B')).map((tie) => tie.tieCode)).toEqual(['B-1']);
		expect(await listTies('final')).toEqual([]);
	});

	test('reads a tie with its rubbers in display order, and finds it by code', async () => {
		const tieId = await createTie({ tieCode: 'A-7' });

		const found = await getTieWithRubbers(tieId);

		expect(found?.tie).toMatchObject({ id: tieId, teamScoreA: 0, winnerTeamId: null });
		expect(found?.rubbers).toHaveLength(5);
		expect(found?.rubbers.map((rubber) => rubber.displayOrder)).toEqual(
			[...found!.rubbers.map((rubber) => rubber.displayOrder)].sort((x, y) => x - y)
		);
		expect(found?.rubbers[0]).toMatchObject({ matchStatus: null, refereeName: null });
		expect((await findTieByCode('A-7'))?.id).toBe(tieId);
		expect(await getTieWithRubbers('missing')).toBeNull();
		expect(await findTieByCode('A-99')).toBeUndefined();
	});

	test('renumbers group tie codes in the new order, and leaves knockout codes alone', async () => {
		const first = await createTie({ tieCode: 'A-1', displayOrder: 0 });
		const second = await createTie({ tieCode: 'A-2', displayOrder: 1 });
		const semi = await createTie({ tieCode: 'SF-1', phase: 'semifinal', displayOrder: 2 });

		await reorderTies([semi, second, first], later);

		const listed = await listTies();
		expect(listed.map((tie) => [tie.id, tie.tieCode, tie.displayOrder])).toEqual([
			[semi, 'SF-1', 0],
			[second, 'A-1', 1],
			[first, 'A-2', 2]
		]);
	});

	test('updates the schedule and moves the lineup deadline with the start time', async () => {
		const tieId = await createTie({ tieCode: 'A-1', scheduledStartAt: '09:00' });
		expect((await findTieByCode('A-1'))?.lineupDueAt).toBe('08:50');

		await updateTieSchedule({
			id: tieId,
			scheduledStartAt: '10:30',
			venue: 'second_gym',
			courtBlockCode: 'C',
			operationNote: '時間変更',
			scheduleChanged: true,
			now: later
		});

		expect(await findTieByCode('A-1')).toMatchObject({
			scheduledStartAt: '10:30',
			lineupDueAt: '10:20',
			venue: 'second_gym',
			courtBlockCode: 'C',
			operationNote: '時間変更',
			scheduleChanged: true,
			updatedAt: later
		});
		await expect(updateTieSchedule({ id: 'missing', now })).rejects.toThrow('対戦が見つかりません');
	});

	test('lists the ties of a team, leaving out cancelled ones', async () => {
		const a = await createTeam({ name: 'A', now });
		const b = await createTeam({ name: 'B', now });
		const played = await createTie({ tieCode: 'A-1', teamAId: a, teamBId: b });
		const cancelled = await createTie({ tieCode: 'A-2', teamAId: b, teamBId: a });
		await cfTestDb.db.update(ties).set({ status: 'cancelled' }).where(eq(ties.id, cancelled));

		expect((await listTiesForTeam(a)).map((tie) => tie.id)).toEqual([played]);
		expect((await listTiesByIds([cancelled, played])).map((tie) => tie.id)).toEqual([
			played,
			cancelled
		]);
		expect(await listTiesByIds([])).toEqual([]);
	});

	// D1 は 1 文に 100 個までしか値を渡せない。ID の一覧がそれを超えても、分けて読む
	test('reads lists of more than 100 IDs', async () => {
		const a = await createTeam({ name: 'A', now });
		const b = await createTeam({ name: 'B', now });
		const tie = await createTie({ tieCode: 'A-1', teamAId: a, teamBId: b });
		const many = (id: string) => [...Array.from({ length: 150 }, (_, i) => `missing-${i}`), id];

		expect((await listTiesByIds(many(tie))).map((row) => row.id)).toEqual([tie]);
		expect(await getTeamNamesByIds(many(a))).toEqual(new Map([[a, 'A']]));
		expect(await listPlayersByIds(many('missing'))).toEqual([]);
	});

	test('deletes a tie; force also deletes the matches of its rubbers', async () => {
		const tournamentId = await createTournament({
			name: 'Cup',
			venue: null,
			startsAt: now,
			endsAt: null,
			now
		});
		const kept = await createTie({ tieCode: 'A-1' });
		const forced = await createTie({ tieCode: 'A-2' });
		const db = cfTestDb.db;
		const matchIds: string[] = [];
		for (const tieId of [kept, forced]) {
			const [rubber] = await db.select().from(rubbers).where(eq(rubbers.tieId, tieId));
			const matchId = await createMatchWithPlayers({
				tournamentId,
				courtId: null,
				discipline: 'MD',
				eventName: 'E',
				category: 'C',
				roundName: 'R',
				players: [
					{ side: 'A', order: 1, name: 'a1', teamName: null },
					{ side: 'A', order: 2, name: 'a2', teamName: null },
					{ side: 'B', order: 1, name: 'b1', teamName: null },
					{ side: 'B', order: 2, name: 'b2', teamName: null }
				],
				now
			});
			await db.update(rubbers).set({ matchId }).where(eq(rubbers.id, rubber.id));
			matchIds.push(matchId);
		}

		await deleteTie(kept);
		await deleteTie(forced, { force: true });

		expect(await listTiesByIds([kept, forced])).toEqual([]);
		const remaining = await db.select({ id: matches.id }).from(matches);
		expect(remaining.map((row) => row.id)).toEqual([matchIds[0]]);
	});
});
