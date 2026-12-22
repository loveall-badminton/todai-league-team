// チーム・選手の読み書き。
import { type GroupCode } from '#lib/domain/tokyoLeague.ts';
import { getRequestDb } from '#lib/server/db/request.ts';
import { batchAll } from '#lib/server/db/utils.ts';
import { teamPlayers, teams } from '#lib/server/db/schema.ts';
import { and, asc, count, eq, inArray } from 'drizzle-orm';

export type Team = typeof teams.$inferSelect;

export type TeamPlayer = typeof teamPlayers.$inferSelect;

export interface TeamSummary extends Team {
	playerCount: number;
}

export async function listTeams(): Promise<TeamSummary[]> {
	const db = getRequestDb();
	const rows = await db.select().from(teams).orderBy(asc(teams.displayOrder), asc(teams.name));
	if (!rows.length) return [];

	const teamIds = rows.map((t) => t.id);
	const counts = await db
		.select({ teamId: teamPlayers.teamId, value: count() })
		.from(teamPlayers)
		.where(inArray(teamPlayers.teamId, teamIds))
		.groupBy(teamPlayers.teamId);

	const countByTeamId = new Map(counts.map((c) => [c.teamId, c.value]));
	return rows.map((team) => ({ ...team, playerCount: countByTeamId.get(team.id) ?? 0 }));
}

export async function listTeamsByGroup(groupCode: GroupCode): Promise<TeamSummary[]> {
	const db = getRequestDb();
	const rows = await db
		.select()
		.from(teams)
		.where(and(eq(teams.groupCode, groupCode), eq(teams.status, 'active')))
		.orderBy(asc(teams.displayOrder), asc(teams.name));
	if (!rows.length) return [];

	const teamIds = rows.map((t) => t.id);
	const counts = await db
		.select({ teamId: teamPlayers.teamId, value: count() })
		.from(teamPlayers)
		.where(inArray(teamPlayers.teamId, teamIds))
		.groupBy(teamPlayers.teamId);

	const countByTeamId = new Map(counts.map((c) => [c.teamId, c.value]));
	return rows.map((team) => ({ ...team, playerCount: countByTeamId.get(team.id) ?? 0 }));
}

export async function getTeamWithPlayers(teamId: string) {
	const db = getRequestDb();
	const team = await db.query.teams.findFirst({ where: eq(teams.id, teamId) });
	if (!team) return null;
	const players = await db
		.select()
		.from(teamPlayers)
		.where(eq(teamPlayers.teamId, teamId))
		.orderBy(asc(teamPlayers.displayOrder), asc(teamPlayers.name));
	return { team, players };
}

export async function createTeam(input: {
	name: string;
	shortName?: string | null;
	groupCode?: GroupCode | null;
	displayOrder?: number;
	now: string;
}) {
	const db = getRequestDb();
	const id = crypto.randomUUID();
	await db.insert(teams).values({
		id,
		name: input.name,
		shortName: input.shortName ?? null,
		groupCode: input.groupCode ?? null,
		displayOrder: input.displayOrder ?? 0,
		createdAt: input.now,
		updatedAt: input.now
	});
	return id;
}

export async function updateTeam(input: {
	id: string;
	name: string;
	shortName?: string | null;
	groupCode?: GroupCode | null;
	displayOrder?: number;
	status?: 'active' | 'withdrawn';
	now: string;
}) {
	const db = getRequestDb();
	await db
		.update(teams)
		.set({
			name: input.name,
			shortName: input.shortName ?? null,
			groupCode: input.groupCode ?? null,
			...(input.displayOrder !== undefined ? { displayOrder: input.displayOrder } : {}),
			status: input.status ?? 'active',
			updatedAt: input.now
		})
		.where(eq(teams.id, input.id));
}

export async function createTeamPlayer(input: {
	teamId: string;
	name: string;
	gender?: 'male' | 'female' | 'unknown';
	displayOrder?: number;
	now: string;
}) {
	const db = getRequestDb();
	const id = crypto.randomUUID();
	await db.insert(teamPlayers).values({
		id,
		teamId: input.teamId,
		name: input.name,
		gender: input.gender ?? 'unknown',
		displayOrder: input.displayOrder ?? 0,
		createdAt: input.now,
		updatedAt: input.now
	});
	return id;
}

export async function bulkCreateTeamPlayers(input: {
	teamId: string;
	names: string[];
	gender?: 'male' | 'female' | 'unknown';
	displayOrderStart: number;
	now: string;
}): Promise<number> {
	const db = getRequestDb();
	if (input.names.length === 0) return 0;

	const rows = input.names.map((name, i) => ({
		id: crypto.randomUUID(),
		teamId: input.teamId,
		name,
		gender: input.gender ?? ('unknown' as const),
		displayOrder: input.displayOrderStart + i,
		createdAt: input.now,
		updatedAt: input.now
	}));

	await db.insert(teamPlayers).values(rows);
	return rows.length;
}

export async function updateTeamPlayer(input: {
	id: string;
	name: string;
	gender: 'male' | 'female' | 'unknown';
	displayOrder?: number;
	status: 'active' | 'inactive';
	now: string;
}) {
	const db = getRequestDb();
	await db
		.update(teamPlayers)
		.set({
			name: input.name,
			gender: input.gender,
			...(input.displayOrder !== undefined ? { displayOrder: input.displayOrder } : {}),
			status: input.status,
			updatedAt: input.now
		})
		.where(eq(teamPlayers.id, input.id));
}

export async function reorderTeams(orderedIds: string[], now: string) {
	const db = getRequestDb();
	await batchAll(
		db,
		orderedIds.map((id, i) =>
			db.update(teams).set({ displayOrder: i, updatedAt: now }).where(eq(teams.id, id))
		)
	);
}

export async function reorderTeamPlayers(orderedIds: string[], now: string) {
	const db = getRequestDb();
	await batchAll(
		db,
		orderedIds.map((id, i) =>
			db.update(teamPlayers).set({ displayOrder: i, updatedAt: now }).where(eq(teamPlayers.id, id))
		)
	);
}

export async function deleteTeam(teamId: string) {
	const db = getRequestDb();
	await db.delete(teams).where(eq(teams.id, teamId));
}

export async function deleteTeamPlayer(playerId: string) {
	const db = getRequestDb();
	await db.delete(teamPlayers).where(eq(teamPlayers.id, playerId));
}

export async function getTeam(teamId: string): Promise<Team | null> {
	const db = getRequestDb();
	const team = await db.query.teams.findFirst({ where: eq(teams.id, teamId) });
	return team ?? null;
}

export async function listPlayersByIds(ids: string[]): Promise<TeamPlayer[]> {
	if (ids.length === 0) return [];
	const db = getRequestDb();
	return db.select().from(teamPlayers).where(inArray(teamPlayers.id, ids));
}

export async function listPlayersForTeam(teamId: string): Promise<TeamPlayer[]> {
	const db = getRequestDb();
	return db
		.select()
		.from(teamPlayers)
		.where(eq(teamPlayers.teamId, teamId))
		.orderBy(asc(teamPlayers.displayOrder), asc(teamPlayers.name));
}

export async function listAllTeamsWithPlayers(): Promise<{ team: Team; players: TeamPlayer[] }[]> {
	const db = getRequestDb();
	const allTeams = await db.select().from(teams).orderBy(asc(teams.displayOrder), asc(teams.name));
	if (!allTeams.length) return [];

	const teamIds = allTeams.map((t) => t.id);
	const allPlayers = await db
		.select()
		.from(teamPlayers)
		.where(inArray(teamPlayers.teamId, teamIds))
		.orderBy(asc(teamPlayers.displayOrder), asc(teamPlayers.name));

	const playersByTeamId = new Map<string, TeamPlayer[]>();
	for (const p of allPlayers) {
		const list = playersByTeamId.get(p.teamId) ?? [];
		list.push(p);
		playersByTeamId.set(p.teamId, list);
	}

	return allTeams.map((team) => ({ team, players: playersByTeamId.get(team.id) ?? [] }));
}

// name だけを引くための軽量版。listTeams() はプレイヤー数を数える追加クエリを
// 伴うため、名前解決だけが目的の呼び出しではこちらを使う。
export async function getTeamNamesByIds(teamIds: string[]): Promise<Map<string, string>> {
	if (teamIds.length === 0) return new Map();
	const db = getRequestDb();
	const rows = await db
		.select({ id: teams.id, name: teams.name })
		.from(teams)
		.where(inArray(teams.id, teamIds));
	return new Map(rows.map((team) => [team.id, team.name]));
}
