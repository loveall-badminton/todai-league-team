import { now as nowIso } from '#lib/utils/now.ts';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { RUBBER_DEFINITIONS, type RubberCode } from '#lib/domain/tokyoLeague.ts';
import { lineupMachine } from '#lib/domain/lineupStatus.ts';
import { tieMachine } from '#lib/domain/tieProgress.ts';
import { getRequestDb } from '#lib/server/db/request.ts';
import { batchAll } from '#lib/server/db/utils.ts';
import { StatusConflictError, expectStatus } from '#lib/server/db/statusGuard.ts';
import { lineupItems, lineupSubmissions, teamPlayers, ties } from '#lib/server/db/schema.ts';
import type { RequestDb } from '#lib/server/repositories/matchStateStore.ts';

type LineupItemInput = {
	rubberCode: RubberCode;
	player1Id: string;
	player2Id: string;
};

type LineupValidation = {
	errors: string[];
	warnings: string[];
};

export type LineupPlayerForValidation = {
	id: string;
	teamId: string;
	gender: 'male' | 'female' | 'unknown';
};

export async function validateLineup(params: {
	tieId: string;
	teamId: string;
	items: LineupItemInput[];
	now?: string;
}): Promise<LineupValidation> {
	const db = getRequestDb();
	const errors: string[] = [];
	const warnings: string[] = [];
	const expectedCodes = RUBBER_DEFINITIONS.map((rubber) => rubber.code);
	const itemsByCode = new Map(params.items.map((item) => [item.rubberCode, item]));

	for (const code of expectedCodes) {
		const item = itemsByCode.get(code);
		const label = RUBBER_DEFINITIONS.find((r) => r.code === code)?.label ?? code;
		if (!item?.player1Id || !item.player2Id) errors.push(`${label}: 未入力です`);
		if (item?.player1Id && item.player1Id === item.player2Id) {
			errors.push(`${label}: 同一種目内で同じ選手は選べません`);
		}
	}

	const ids = [
		...new Set(params.items.flatMap((item) => [item.player1Id, item.player2Id]).filter(Boolean))
	];
	const players =
		ids.length > 0 ? await db.select().from(teamPlayers).where(inArray(teamPlayers.id, ids)) : [];
	const playerMap = new Map(players.map((player) => [player.id, player]));

	for (const id of ids) {
		const player = playerMap.get(id);
		if (!player || player.teamId !== params.teamId) {
			errors.push('チーム外の選手が含まれています');
			break;
		}
	}

	errors.push(...validateLineupRules(params.items, players));

	return { errors: [...new Set(errors)], warnings: [...new Set(warnings)] };
}

export function validateLineupRules(
	items: LineupItemInput[],
	players: LineupPlayerForValidation[]
) {
	const violations: string[] = [];
	const playerMap = new Map(players.map((player) => [player.id, player]));

	for (const item of items) {
		const player1 = playerMap.get(item.player1Id);
		const player2 = playerMap.get(item.player2Id);
		if (!player1 || !player2) continue;

		const labelOf = (code: string) =>
			RUBBER_DEFINITIONS.find((r) => r.code === code)?.label ?? code;

		if (item.rubberCode === 'WD1' && [player1.gender, player2.gender].includes('male')) {
			violations.push(`${labelOf('WD1')}に男性が含まれています`);
		}
		if (item.rubberCode.startsWith('MD') && [player1.gender, player2.gender].includes('female')) {
			violations.push(`${labelOf(item.rubberCode)}に女性が含まれています`);
		}
		if (item.rubberCode === 'XD1') {
			const genders = new Set([player1.gender, player2.gender]);
			if (!genders.has('male') || !genders.has('female')) {
				violations.push(`${labelOf('XD1')}が男女ペアではありません`);
			}
		}
	}

	const appearances = new Map<string, number>();
	for (const item of items) {
		for (const id of [item.player1Id, item.player2Id]) {
			if (!id) continue;
			appearances.set(id, (appearances.get(id) ?? 0) + 1);
		}
	}
	if ([...appearances.values()].some((count) => count > 1)) {
		violations.push('同一選手が複数種目に出場しています');
	}

	return [...new Set(violations)];
}

export async function saveLineupDraft(params: {
	tieId: string;
	teamId: string;
	items: LineupItemInput[];
	now?: string;
}) {
	const db = getRequestDb();
	const now = params.now ?? nowIso();
	const validation = await validateLineup({ ...params, now });
	if (validation.errors.length > 0) {
		throw new Error(validation.errors.join('\n'));
	}

	const tie = await db.query.ties.findFirst({ where: eq(ties.id, params.tieId) });
	if (!tie) throw new Error('Tie not found');
	const side = tie.teamAId === params.teamId ? 'A' : tie.teamBId === params.teamId ? 'B' : null;
	if (!side) throw new Error('Team is not assigned to this tie');

	const existing = await db.query.lineupSubmissions.findFirst({
		where: and(
			eq(lineupSubmissions.tieId, params.tieId),
			eq(lineupSubmissions.teamId, params.teamId)
		)
	});
	const draft = existing && lineupMachine.transition(existing.status, 'save');

	const submissionId = existing?.id ?? crypto.randomUUID();
	if (!existing) {
		await db.insert(lineupSubmissions).values({
			id: submissionId,
			tieId: params.tieId,
			teamId: params.teamId,
			side,
			status: 'draft',
			createdAt: now,
			updatedAt: now
		});
	} else if (draft) {
		await batchAll(db, [
			expectStatus(db, lineupSubmissions, submissionId, existing.status),
			db
				.update(lineupSubmissions)
				.set({ status: draft, updatedAt: now })
				.where(eq(lineupSubmissions.id, submissionId))
		]);
	}

	await db
		.insert(lineupItems)
		.values(
			params.items.map((item) => ({
				id: crypto.randomUUID(),
				submissionId,
				rubberCode: item.rubberCode,
				player1Id: item.player1Id,
				player2Id: item.player2Id,
				createdAt: now,
				updatedAt: now
			}))
		)
		.onConflictDoUpdate({
			target: [lineupItems.submissionId, lineupItems.rubberCode],
			set: {
				player1Id: sql`excluded.player1_id`,
				player2Id: sql`excluded.player2_id`,
				updatedAt: now
			}
		});

	return validation;
}

export async function submitLineup(params: { tieId: string; teamId: string; now?: string }) {
	const db = getRequestDb();
	const now = params.now ?? nowIso();
	const submission = await getSubmission(params.tieId, params.teamId);
	const items = await getSubmissionItems(submission.id);
	const validation = await validateLineup({
		tieId: params.tieId,
		teamId: params.teamId,
		items,
		now
	});
	if (validation.errors.length > 0) throw new Error(validation.errors.join('\n'));
	const submitted = lineupMachine.transition(submission.status, 'submit');
	await batchAll(db, [
		expectStatus(db, lineupSubmissions, submission.id, submission.status),
		db
			.update(lineupSubmissions)
			.set({ status: submitted, submittedAt: now, updatedAt: now })
			.where(eq(lineupSubmissions.id, submission.id))
	]);
	await updateTieLineupStatus(params.tieId, now);
	return validation;
}

export async function lockLineup(params: { tieId: string; teamId: string; now?: string }) {
	const db = getRequestDb();
	const now = params.now ?? nowIso();
	const submission = await getSubmission(params.tieId, params.teamId);
	const locked = lineupMachine.transition(submission.status, 'lock');
	await batchAll(db, [
		expectStatus(db, lineupSubmissions, submission.id, submission.status),
		db
			.update(lineupSubmissions)
			.set({ status: locked, lockedAt: now, updatedAt: now })
			.where(eq(lineupSubmissions.id, submission.id))
	]);
	await updateTieLineupStatus(params.tieId, now);
}

export async function unlockLineup(params: { tieId: string; teamId: string; now?: string }) {
	const db = getRequestDb();
	const now = params.now ?? nowIso();
	const submission = await getSubmission(params.tieId, params.teamId);
	const submitted = lineupMachine.transition(submission.status, 'unlock');
	await batchAll(db, [
		expectStatus(db, lineupSubmissions, submission.id, submission.status),
		db
			.update(lineupSubmissions)
			.set({ status: submitted, lockedAt: null, updatedAt: now })
			.where(eq(lineupSubmissions.id, submission.id))
	]);
	await updateTieLineupStatus(params.tieId, now);
}

// 対戦開始(startTie)がオーダー公開を兼ねるため、公開だけを行う独立した操作・ステータスは持たない。
export function buildRevealLineupsStatements(
	db: RequestDb,
	tieId: string,
	submissions: (typeof lineupSubmissions.$inferSelect)[],
	now: string
) {
	if (submissions.length < 2) throw new Error('両チームのオーダーが提出されていません');
	for (const s of submissions) {
		if (s.status === 'draft')
			throw new Error('下書き状態のオーダーがあります。先に提出してください');
	}
	return [
		...submissions.flatMap((submission) => [
			expectStatus(db, lineupSubmissions, submission.id, submission.status),
			db
				.update(lineupSubmissions)
				.set({
					status: lineupMachine.transition(submission.status, 'reveal'),
					revealedAt: now,
					updatedAt: now
				})
				.where(eq(lineupSubmissions.id, submission.id))
		]),
		db.update(ties).set({ lineupsRevealedAt: now, updatedAt: now }).where(eq(ties.id, tieId))
	];
}

/** 対戦の両チームのオーダーを、提出と中身の 2 回の問い合わせで読む(提出ごとに中身を引かない) */
export async function loadTieLineupRows(tieId: string) {
	const db = getRequestDb();
	const submissions = await db
		.select()
		.from(lineupSubmissions)
		.where(eq(lineupSubmissions.tieId, tieId))
		.orderBy(asc(lineupSubmissions.side));
	const items = submissions.length
		? await db
				.select()
				.from(lineupItems)
				.where(
					inArray(
						lineupItems.submissionId,
						submissions.map((submission) => submission.id)
					)
				)
				.orderBy(asc(lineupItems.rubberCode))
		: [];
	return { submissions, items };
}

export function groupLineupRows({
	submissions,
	items
}: Awaited<ReturnType<typeof loadTieLineupRows>>): {
	submission: typeof lineupSubmissions.$inferSelect;
	items: LineupItemInput[];
}[] {
	const itemsBySubmissionId = Map.groupBy(items, (item) => item.submissionId);
	return submissions.map((submission) => ({
		submission,
		items: (itemsBySubmissionId.get(submission.id) ?? []).map((row) => ({
			rubberCode: row.rubberCode,
			player1Id: row.player1Id,
			player2Id: row.player2Id
		}))
	}));
}

export async function getLineupsForTie(tieId: string) {
	return groupLineupRows(await loadTieLineupRows(tieId));
}

async function getSubmission(tieId: string, teamId: string) {
	const db = getRequestDb();
	const submission = await db.query.lineupSubmissions.findFirst({
		where: and(eq(lineupSubmissions.tieId, tieId), eq(lineupSubmissions.teamId, teamId))
	});
	if (!submission) throw new Error('オーダー下書きがありません');
	return submission;
}

async function getSubmissionItems(submissionId: string): Promise<LineupItemInput[]> {
	const db = getRequestDb();
	const rows = await db
		.select()
		.from(lineupItems)
		.where(eq(lineupItems.submissionId, submissionId))
		.orderBy(asc(lineupItems.rubberCode));
	return rows.map((row) => ({
		rubberCode: row.rubberCode,
		player1Id: row.player1Id,
		player2Id: row.player2Id
	}));
}

export async function getLineupItemsForTeam(tieId: string, teamId: string) {
	const db = getRequestDb();
	const submission = await db.query.lineupSubmissions.findFirst({
		where: and(eq(lineupSubmissions.tieId, tieId), eq(lineupSubmissions.teamId, teamId))
	});
	const items = submission
		? await db
				.select()
				.from(lineupItems)
				.where(eq(lineupItems.submissionId, submission.id))
				.orderBy(asc(lineupItems.rubberCode))
		: [];
	return { submission: submission ?? null, items };
}

/**
 * オーダーの提出状況から、対抗戦の状態(オーダー待ち・揃った)を決め直す。
 * 両チームが同時に提出すると、先に書いた方の結果で状態が変わっていることがある。
 * そのときは読み直して決め直す(提出そのものはもう保存されているので、利用者には断らない)
 */
async function updateTieLineupStatus(tieId: string, now: string, attempts = 3) {
	const db = getRequestDb();
	const submissions = await db
		.select()
		.from(lineupSubmissions)
		.where(eq(lineupSubmissions.tieId, tieId));
	const ready =
		submissions.length >= 2 && submissions.every((submission) => submission.status !== 'draft');
	const tie = await db.query.ties.findFirst({ where: eq(ties.id, tieId) });
	// 始まったあとの対抗戦の状態は、オーダーでは変えない
	const status = tie && tieMachine.next(tie.status, ready ? 'lineupsReady' : 'lineupsPending');
	if (!tie || !status) return;
	try {
		await batchAll(db, [
			expectStatus(db, ties, tieId, tie.status),
			db.update(ties).set({ status, updatedAt: now }).where(eq(ties.id, tieId))
		]);
	} catch (error) {
		if (!(error instanceof StatusConflictError) || attempts <= 1) throw error;
		await updateTieLineupStatus(tieId, now, attempts - 1);
	}
}
