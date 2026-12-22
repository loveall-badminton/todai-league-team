// 対抗戦(tie)・審判割り当て・順位の手動上書き・順位決定戦の読み書き。
import { isGroupPhase, type GroupCode, type TiePhase } from '#lib/domain/tokyoLeague.ts';
import { getRequestDb } from '#lib/server/db/request.ts';
import { batchAll, batchQuery } from '#lib/server/db/utils.ts';
import {
	groupStandingOverrides,
	matches,
	officiatingAssignments,
	rankingTiebreakers,
	rubbers,
	teams,
	ties
} from '#lib/server/db/schema.ts';
import { ensureDefaultSettings } from '#lib/server/services/tokyoLeagueSetupService.ts';
import { resolveUpdatedLineupDueAt } from '#lib/server/services/tieService.ts';
import { and, asc, eq, inArray, isNotNull, ne, or } from 'drizzle-orm';

export type Tie = typeof ties.$inferSelect;

export type RankingTiebreaker = typeof rankingTiebreakers.$inferSelect;

export interface TieSummary extends Tie {
	teamAName: string | null;
	teamBName: string | null;
	officiatingTeamId: string | null;
	officiatingTeamName: string | null;
	officiatingTeamIds: string[];
	officiatingTeamNames: string[];
	officiatingNote: string | null;
	rubberCount: number;
}

export async function deleteTie(tieId: string, options?: { force?: boolean }) {
	const db = getRequestDb();
	if (options?.force) {
		const linkedMatches = await db
			.select({ matchId: rubbers.matchId })
			.from(rubbers)
			.where(and(eq(rubbers.tieId, tieId), isNotNull(rubbers.matchId)));

		const matchIds = linkedMatches.map((row) => row.matchId).filter((id): id is string => !!id);
		if (matchIds.length > 0) {
			await db.delete(matches).where(inArray(matches.id, matchIds));
		}
	}
	await db.delete(ties).where(eq(ties.id, tieId));
}

export async function reorderTies(orderedIds: string[], now: string) {
	const db = getRequestDb();
	const existing = await db
		.select({ id: ties.id, tieCode: ties.tieCode, phase: ties.phase })
		.from(ties)
		.where(inArray(ties.id, orderedIds));
	const idMap = new Map(existing.map((t) => [t.id, t]));

	// 予選リーグ(group_a/group_b)のみ試合番号を並び順に追従させる。決勝トーナメントの試合番号は固定。
	// フェーズごとに連番を振るため、混在リスト内でのグローバルな index ではなく、
	// 同フェーズ内での相対順で数える。
	const groupCounters = new Map<string, number>();
	const updates = orderedIds.map((id, i) => {
		const tie = idMap.get(id);
		let tieCode: string | undefined;
		if (tie && isGroupPhase(tie.phase) && tie.tieCode) {
			const nextNo = (groupCounters.get(tie.phase) ?? 0) + 1;
			groupCounters.set(tie.phase, nextNo);
			const newCode = tie.tieCode.replace(/-(\d+)$/, `-${nextNo}`);
			if (newCode !== tie.tieCode) tieCode = newCode;
		}
		return { id, displayOrder: i, tieCode };
	});

	// tieCode にはユニーク制約があるため、並び替えで値を入れ替える際に一時コードを
	// 挟まないと「他の行がまだ持っている値」に更新しようとして制約違反になる。
	const codeChanges = updates.filter((u) => u.tieCode);
	if (codeChanges.length > 0) {
		await batchAll(
			db,
			codeChanges.map((u) =>
				db
					.update(ties)
					.set({ tieCode: `__reorder_tmp__${u.id}` })
					.where(eq(ties.id, u.id))
			)
		);
	}

	await batchAll(
		db,
		updates.map((u) => {
			const set: Partial<typeof ties.$inferInsert> = {
				displayOrder: u.displayOrder,
				updatedAt: now
			};
			if (u.tieCode) set.tieCode = u.tieCode;
			return db.update(ties).set(set).where(eq(ties.id, u.id));
		})
	);
}

export async function listTies(phase?: TiePhase): Promise<TieSummary[]> {
	const db = getRequestDb();

	const [tieRows, teamRows] = await db.batch([
		phase
			? db
					.select()
					.from(ties)
					.where(eq(ties.phase, phase))
					.orderBy(asc(ties.displayOrder), asc(ties.tieCode))
			: db.select().from(ties).orderBy(asc(ties.displayOrder), asc(ties.tieCode)),
		db.select().from(teams)
	]);

	const teamMap = new Map(teamRows.map((t) => [t.id, t.name]));

	if (!tieRows.length) return [];

	const tieIds = tieRows.map((tie) => tie.id);

	// D1 の bind 変数上限対策で分割しつつ、チャンクごとに db.batch で1リクエストにまとめる
	const chunkResults = await batchQuery(tieIds, async (chunk) => {
		const [chunkRubbers, chunkAssignments] = await db.batch([
			db
				.select({ tieId: rubbers.tieId, winnerSide: rubbers.winnerSide })
				.from(rubbers)
				.where(inArray(rubbers.tieId, chunk)),
			db
				.select()
				.from(officiatingAssignments)
				.where(
					and(
						inArray(officiatingAssignments.tieId, chunk),
						eq(officiatingAssignments.role, 'umpire_team')
					)
				)
				.orderBy(asc(officiatingAssignments.createdAt))
		]);
		return [{ rubbers: chunkRubbers, assignments: chunkAssignments }];
	});
	const rubberRows = chunkResults.flatMap((result) => result.rubbers);
	const allAssignments = chunkResults.flatMap((result) => result.assignments);

	const summaryByTieId = summarizeTieSummaries(tieRows, rubberRows);

	const assignmentsByTieId = new Map<string, typeof allAssignments>();
	for (const a of allAssignments) {
		const list = assignmentsByTieId.get(a.tieId) ?? [];
		list.push(a);
		assignmentsByTieId.set(a.tieId, list);
	}

	return tieRows.map((tie) => {
		const assignments = assignmentsByTieId.get(tie.id) ?? [];
		const assignment = assignments[0] ?? null;
		const assignedTeamIds = assignments
			.map((row) => row.assignedTeamId)
			.filter((id): id is string => !!id);
		const assignedTeamNames = assignedTeamIds
			.map((id) => teamMap.get(id))
			.filter((name): name is string => !!name);
		const summary = summaryByTieId.get(tie.id) ?? {
			rubberCount: 0,
			teamScoreA: tie.teamScoreA,
			teamScoreB: tie.teamScoreB,
			winnerTeamId: tie.winnerTeamId
		};

		return {
			...tie,
			teamScoreA: summary.teamScoreA,
			teamScoreB: summary.teamScoreB,
			winnerTeamId: summary.winnerTeamId,
			teamAName: (tie.teamAId ? teamMap.get(tie.teamAId) : null) ?? null,
			teamBName: (tie.teamBId ? teamMap.get(tie.teamBId) : null) ?? null,
			officiatingTeamId: assignedTeamIds[0] ?? null,
			officiatingTeamName: assignedTeamNames[0] ?? null,
			officiatingTeamIds: assignedTeamIds,
			officiatingTeamNames: assignedTeamNames,
			officiatingNote: assignment?.note ?? null,
			rubberCount: summary.rubberCount
		};
	});
}

export async function listGroupTies(groupCode: GroupCode): Promise<TieSummary[]> {
	return listTies(groupCode === 'A' ? 'group_a' : 'group_b');
}

export async function getTieWithRubbers(tieId: string) {
	const db = getRequestDb();
	const tie = await db.query.ties.findFirst({ where: eq(ties.id, tieId) });
	if (!tie) return null;
	const rubberRows = await db
		.select()
		.from(rubbers)
		.leftJoin(matches, eq(rubbers.matchId, matches.id))
		.where(eq(rubbers.tieId, tie.id))
		.orderBy(asc(rubbers.displayOrder));
	const summary = summarizeTieSummaries(
		[tie],
		rubberRows.map(({ rubbers: rubber }) => ({
			tieId: rubber.tieId,
			winnerSide: rubber.winnerSide
		}))
	).get(tie.id);
	return {
		tie: summary
			? {
					...tie,
					teamScoreA: summary.teamScoreA,
					teamScoreB: summary.teamScoreB,
					winnerTeamId: summary.winnerTeamId
				}
			: tie,
		rubbers: rubberRows.map(({ rubbers: rubber, matches: match }) => ({
			...rubber,
			matchStatus: match?.status ?? null,
			refereeName: match?.refereeName ?? null,
			winnerConfirmedAt: match?.winnerConfirmedAt ?? null,
			winnerConfirmedBySide: match?.winnerConfirmedBySide ?? null
		}))
	};
}

export async function findTieByCode(tieCode: string) {
	const db = getRequestDb();
	return db.query.ties.findFirst({ where: eq(ties.tieCode, tieCode) });
}

function summarizeTieSummaries(
	tieRows: Pick<Tie, 'id' | 'teamAId' | 'teamBId'>[],
	rubberRows: Pick<typeof rubbers.$inferSelect, 'tieId' | 'winnerSide'>[]
) {
	const summaries = new Map<
		string,
		{ rubberCount: number; teamScoreA: number; teamScoreB: number; winnerTeamId: string | null }
	>();

	for (const tie of tieRows) {
		summaries.set(tie.id, {
			rubberCount: 0,
			teamScoreA: 0,
			teamScoreB: 0,
			winnerTeamId: null
		});
	}

	for (const rubber of rubberRows) {
		const summary = summaries.get(rubber.tieId);
		if (!summary) continue;
		summary.rubberCount += 1;
		if (rubber.winnerSide === 'A') summary.teamScoreA += 1;
		if (rubber.winnerSide === 'B') summary.teamScoreB += 1;
	}

	for (const tie of tieRows) {
		const summary = summaries.get(tie.id);
		if (!summary) continue;
		if (summary.teamScoreA >= 3) summary.winnerTeamId = tie.teamAId ?? null;
		else if (summary.teamScoreB >= 3) summary.winnerTeamId = tie.teamBId ?? null;
	}

	return summaries;
}

export async function updateTieSchedule(input: {
	id: string;
	scheduledStartAt?: string | null;
	venue?: 'first_gym' | 'second_gym' | null;
	courtBlockCode?: string | null;
	lineupDueAt?: string | null;
	operationNote?: string | null;
	scheduleChanged?: boolean;
	now: string;
}) {
	const db = getRequestDb();
	const [existing, settings] = await Promise.all([
		db.query.ties.findFirst({ where: eq(ties.id, input.id) }),
		ensureDefaultSettings(input.now)
	]);
	if (!existing) {
		throw new Error('対戦が見つかりません');
	}
	const lineupDueAt = resolveUpdatedLineupDueAt({
		existingLineupDueAt: existing.lineupDueAt,
		existingLineupDuePolicy: existing.lineupDuePolicy,
		updatedScheduledStartAt: input.scheduledStartAt,
		updatedLineupDueAt: input.lineupDueAt,
		scheduleChanged: input.scheduleChanged,
		defaultMinutesBefore: settings.defaultLineupDueMinutesBefore
	});
	await db
		.update(ties)
		.set({
			scheduledStartAt: input.scheduledStartAt ?? null,
			venue: input.venue ?? null,
			courtBlockCode: input.courtBlockCode ?? null,
			lineupDueAt,
			operationNote: input.operationNote ?? null,
			scheduleChanged: input.scheduleChanged ?? false,
			updatedAt: input.now
		})
		.where(eq(ties.id, input.id));
}

export async function assignOfficiatingTeams(input: {
	tieId: string;
	assignedTeamIds: string[];
	note?: string | null;
	now: string;
}) {
	const db = getRequestDb();
	const existing = await db.query.officiatingAssignments.findMany({
		where: and(
			eq(officiatingAssignments.tieId, input.tieId),
			eq(officiatingAssignments.role, 'umpire_team')
		)
	});
	const assignedTeamIds = [...new Set(input.assignedTeamIds.filter(Boolean))];
	const existingTeamIds = existing
		.map((assignment) => assignment.assignedTeamId)
		.filter((id): id is string => !!id);
	const changed =
		existingTeamIds.length !== assignedTeamIds.length ||
		existingTeamIds.some((id) => !assignedTeamIds.includes(id)) ||
		assignedTeamIds.some((id) => !existingTeamIds.includes(id)) ||
		existing.some((assignment) => (assignment.note ?? null) !== (input.note ?? null));
	const status: 'scheduled' | 'changed' =
		changed && existing.some((assignment) => assignment.status === 'confirmed')
			? 'changed'
			: 'scheduled';

	await db
		.delete(officiatingAssignments)
		.where(
			and(
				eq(officiatingAssignments.tieId, input.tieId),
				eq(officiatingAssignments.role, 'umpire_team')
			)
		);

	if (assignedTeamIds.length === 0) return;

	await db.insert(officiatingAssignments).values(
		assignedTeamIds.map((assignedTeamId) => ({
			id: crypto.randomUUID(),
			tieId: input.tieId,
			assignedTeamId,
			role: 'umpire_team' as const,
			status,
			note: input.note ?? null,
			createdAt: input.now,
			updatedAt: input.now
		}))
	);
}

export async function setGroupStandingOverride(input: {
	groupCode: GroupCode;
	teamId: string;
	manualRank: number;
	reason?: string | null;
	now: string;
}) {
	const db = getRequestDb();
	const existing = await db.query.groupStandingOverrides.findFirst({
		where: and(
			eq(groupStandingOverrides.groupCode, input.groupCode),
			eq(groupStandingOverrides.teamId, input.teamId)
		)
	});
	if (!existing) {
		await db.insert(groupStandingOverrides).values({
			id: crypto.randomUUID(),
			groupCode: input.groupCode,
			teamId: input.teamId,
			manualRank: input.manualRank,
			reason: input.reason ?? null,
			createdAt: input.now,
			updatedAt: input.now
		});
		return;
	}

	await db
		.update(groupStandingOverrides)
		.set({ manualRank: input.manualRank, reason: input.reason ?? null, updatedAt: input.now })
		.where(eq(groupStandingOverrides.id, existing.id));
}

export async function listRankingTiebreakers(groupCode?: GroupCode): Promise<RankingTiebreaker[]> {
	const db = getRequestDb();
	return groupCode
		? db
				.select()
				.from(rankingTiebreakers)
				.where(eq(rankingTiebreakers.groupCode, groupCode))
				.orderBy(asc(rankingTiebreakers.createdAt))
		: db.select().from(rankingTiebreakers).orderBy(asc(rankingTiebreakers.createdAt));
}

export async function listTiesForTeam(teamId: string): Promise<Tie[]> {
	const db = getRequestDb();
	return db
		.select()
		.from(ties)
		.where(
			and(or(eq(ties.teamAId, teamId), eq(ties.teamBId, teamId)), ne(ties.status, 'cancelled'))
		)
		.orderBy(asc(ties.displayOrder), asc(ties.tieCode));
}

export async function listOfficiatingTieIds(teamId: string): Promise<string[]> {
	const db = getRequestDb();
	const rows = await db
		.select({ tieId: officiatingAssignments.tieId })
		.from(officiatingAssignments)
		.where(
			and(
				eq(officiatingAssignments.assignedTeamId, teamId),
				eq(officiatingAssignments.role, 'umpire_team')
			)
		);
	return [...new Set(rows.map((row) => row.tieId))];
}

export async function listTiesByIds(ids: string[]): Promise<Tie[]> {
	if (ids.length === 0) return [];
	const db = getRequestDb();
	return db
		.select()
		.from(ties)
		.where(inArray(ties.id, ids))
		.orderBy(asc(ties.displayOrder), asc(ties.tieCode));
}

export async function getOfficiatingAssignment(tieId: string): Promise<{
	assignedTeamId: string | null;
	assignedTeamIds: string[];
	note: string | null;
} | null> {
	const db = getRequestDb();
	const assignments = await db.query.officiatingAssignments.findMany({
		where: and(
			eq(officiatingAssignments.tieId, tieId),
			eq(officiatingAssignments.role, 'umpire_team')
		),
		orderBy: [asc(officiatingAssignments.createdAt)]
	});
	if (assignments.length === 0) return null;
	const assignedTeamIds = assignments
		.map((assignment) => assignment.assignedTeamId)
		.filter((id): id is string => !!id);
	return {
		assignedTeamId: assignedTeamIds[0] ?? null,
		assignedTeamIds,
		note: assignments[0]?.note ?? null
	};
}
