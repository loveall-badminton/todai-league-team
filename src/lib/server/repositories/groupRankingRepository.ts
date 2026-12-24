// 予選リーグ順位の手動上書きと、順位決定戦の読み書き。
import type { GroupCode } from '#lib/domain/tokyoLeague.ts';
import { getRequestDb } from '#lib/server/db/request.ts';
import { groupStandingOverrides, rankingTiebreakers } from '#lib/server/db/schema.ts';
import { and, asc, eq } from 'drizzle-orm';

export type RankingTiebreaker = typeof rankingTiebreakers.$inferSelect;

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
