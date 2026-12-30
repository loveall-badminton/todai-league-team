// 種目の結果から対抗戦(tie)の勝敗・スコア・状態を計算し直す。
import { now as nowIso } from '#lib/utils/now.ts';
import { asc, eq } from 'drizzle-orm';
import { getRequestDb } from '#lib/server/db/request.ts';
import type { RequestDb } from '#lib/server/repositories/matchStateStore.ts';
import { matches, rubbers, ties } from '#lib/server/db/schema.ts';
import { calculateTieResult, rubberStatusFromMatchResultStatus } from '#lib/domain/tieProgress.ts';

export async function recalculateTieResult(tieId: string, now = nowIso(), dbParam?: RequestDb) {
	const db = dbParam ?? getRequestDb();
	// db.batch の中の findFirst は、行がないと drizzle が落ちるので select … limit 1 にする
	const [[tie], rubberRows] = await db.batch([
		db.select().from(ties).where(eq(ties.id, tieId)).limit(1),
		db.select().from(rubbers).where(eq(rubbers.tieId, tieId)).orderBy(asc(rubbers.displayOrder))
	]);
	if (!tie) throw new Error('Tie not found');
	const result = calculateTieResult(tie, rubberRows);

	await db
		.update(ties)
		.set({
			teamScoreA: result.teamScoreA,
			teamScoreB: result.teamScoreB,
			winnerTeamId: result.winnerTeamId,
			status: result.status,
			actualEndAt: result.decided
				? (tie.actualEndAt ?? now)
				: result.status === 'playing'
					? null
					: tie.actualEndAt,
			updatedAt: now
		})
		.where(eq(ties.id, tieId));
	return result;
}

/** 試合の結果を種目に写し、対抗戦の結果を計算し直す。結果の出ていない試合では何もしない */
export async function syncRubberResultFromMatch(matchId: string, now = nowIso()) {
	const db = getRequestDb();
	const match = await db.query.matches.findFirst({ where: eq(matches.id, matchId) });
	if (!match?.rubberId) return;
	const rubberStatus = rubberStatusFromMatchResultStatus(match.status);
	if (!rubberStatus || !match.winnerSide) return;

	await db
		.update(rubbers)
		.set({
			status: rubberStatus,
			winnerSide: match.winnerSide,
			updatedAt: now
		})
		.where(eq(rubbers.id, match.rubberId));

	const rubber = await db.query.rubbers.findFirst({ where: eq(rubbers.id, match.rubberId) });
	if (rubber) await recalculateTieResult(rubber.tieId, now);
}
