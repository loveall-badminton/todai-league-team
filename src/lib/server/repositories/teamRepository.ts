// チーム・選手の読み書き。
import { type GroupCode } from '#lib/domain/tokyoLeague.ts';
import { getRequestDb } from '#lib/server/db/request.ts';
import { batchAll, batchQuery, chunkRows } from '#lib/server/db/utils.ts';
import { teamPlayers, teams } from '#lib/server/db/schema.ts';
import { and, asc, count, eq, inArray } from 'drizzle-orm';

export type Team = typeof teams.$inferSelect;

export type TeamPlayer = typeof teamPlayers.$inferSelect;

export interface TeamSummary extends Team {
	playerCount: number;
}

type NewTeamPlayer = typeof teamPlayers.$inferInsert;

// 選手 1 行でバインドする値(id, team_id, name, gender, display_order, status, created_at, updated_at)
const PLAYER_COLUMNS = 8;
// チーム 1 行でバインドする値(id, name, short_name, group_code, display_order, status, created_at, updated_at)
const TEAM_COLUMNS = 8;

export async function listTeams(): Promise<TeamSummary[]> {
	const db = getRequestDb();
	const rows = await db.select().from(teams).orderBy(asc(teams.displayOrder), asc(teams.name));
	if (!rows.length) return [];

	// 全チームの分なので絞らずに数える(ID を並べると、チームが 100 を超えたときに D1 の上限に当たる)
	const counts = await db
		.select({ teamId: teamPlayers.teamId, value: count() })
		.from(teamPlayers)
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

	const counts = await db
		.select({ teamId: teamPlayers.teamId, value: count() })
		.from(teamPlayers)
		.where(
			inArray(
				teamPlayers.teamId,
				db
					.select({ id: teams.id })
					.from(teams)
					.where(and(eq(teams.groupCode, groupCode), eq(teams.status, 'active')))
			)
		)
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

	const rows: NewTeamPlayer[] = input.names.map((name, i) => ({
		id: crypto.randomUUID(),
		teamId: input.teamId,
		name,
		gender: input.gender ?? 'unknown',
		displayOrder: input.displayOrderStart + i,
		status: 'active',
		createdAt: input.now,
		updatedAt: input.now
	}));

	await batchAll(
		db,
		chunkRows(rows, PLAYER_COLUMNS).map((chunk) => db.insert(teamPlayers).values(chunk))
	);
	return rows.length;
}

/**
 * CSV の取り込み。新しいチームと選手を、1 回の batch でまとめて書く
 * (途中で失敗しても、一部だけ取り込まれた状態を残さない)。
 */
export async function importTeamsAndPlayers(input: {
	newTeams: { id: string; name: string; displayOrder: number }[];
	players: {
		teamId: string;
		name: string;
		gender: 'male' | 'female' | 'unknown';
		displayOrder: number;
	}[];
	now: string;
}): Promise<void> {
	const db = getRequestDb();
	const teamRows: (typeof teams.$inferInsert)[] = input.newTeams.map((team) => ({
		id: team.id,
		name: team.name,
		shortName: null,
		groupCode: null,
		displayOrder: team.displayOrder,
		status: 'active',
		createdAt: input.now,
		updatedAt: input.now
	}));
	const playerRows: NewTeamPlayer[] = input.players.map((player) => ({
		id: crypto.randomUUID(),
		...player,
		status: 'active',
		createdAt: input.now,
		updatedAt: input.now
	}));
	await batchAll(db, [
		...chunkRows(teamRows, TEAM_COLUMNS).map((chunk) => db.insert(teams).values(chunk)),
		...chunkRows(playerRows, PLAYER_COLUMNS).map((chunk) => db.insert(teamPlayers).values(chunk))
	]);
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
	return batchQuery(ids, (batch) =>
		db.select().from(teamPlayers).where(inArray(teamPlayers.id, batch))
	);
}

export async function listPlayersForTeam(teamId: string): Promise<TeamPlayer[]> {
	const db = getRequestDb();
	return db
		.select()
		.from(teamPlayers)
		.where(eq(teamPlayers.teamId, teamId))
		.orderBy(asc(teamPlayers.displayOrder), asc(teamPlayers.name));
}

/** 複数チームの選手を 1 回で引く(チームごとに引くと N+1 になる)。表示順に並ぶ */
export async function listPlayersByTeamIds(teamIds: string[]): Promise<Map<string, TeamPlayer[]>> {
	const playersByTeamId = new Map<string, TeamPlayer[]>(teamIds.map((id) => [id, []]));
	if (teamIds.length === 0) return playersByTeamId;
	const db = getRequestDb();
	const rows = await batchQuery(teamIds, (batch) =>
		db
			.select()
			.from(teamPlayers)
			.where(inArray(teamPlayers.teamId, batch))
			.orderBy(asc(teamPlayers.displayOrder), asc(teamPlayers.name))
	);
	for (const player of rows) playersByTeamId.get(player.teamId)?.push(player);
	return playersByTeamId;
}

export async function listAllTeamsWithPlayers(): Promise<{ team: Team; players: TeamPlayer[] }[]> {
	const db = getRequestDb();
	const allTeams = await db.select().from(teams).orderBy(asc(teams.displayOrder), asc(teams.name));
	if (!allTeams.length) return [];

	const playersByTeamId = await listPlayersByTeamIds(allTeams.map((t) => t.id));
	return allTeams.map((team) => ({ team, players: playersByTeamId.get(team.id) ?? [] }));
}

// name だけを引くための軽量版。listTeams() はプレイヤー数を数える追加クエリを
// 伴うため、名前解決だけが目的の呼び出しではこちらを使う。
export async function getTeamNamesByIds(teamIds: string[]): Promise<Map<string, string>> {
	if (teamIds.length === 0) return new Map();
	const db = getRequestDb();
	const rows = await batchQuery(teamIds, (batch) =>
		db.select({ id: teams.id, name: teams.name }).from(teams).where(inArray(teams.id, batch))
	);
	return new Map(rows.map((team) => [team.id, team.name]));
}
