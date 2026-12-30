// 対抗戦の審判チーム割り当て(officiating_assignments、role = umpire_team)の読み書き。
import { getRequestDb } from '#lib/server/db/request.ts';
import { officiatingAssignments } from '#lib/server/db/schema.ts';
import { and, asc, eq } from 'drizzle-orm';
import { officiatingMachine } from '#lib/domain/officiatingStatus.ts';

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
	// 同じ対抗戦の割り当ては同じ状態を持つ。変わったときだけ表で次の状態を決める
	const previous = existing[0]?.status ?? 'scheduled';
	const status = changed ? officiatingMachine.transition(previous, 'reassign') : previous;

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
