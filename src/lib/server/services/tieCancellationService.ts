// 種目のキャンセルと、勝敗が決まった対抗戦の残り種目の打ち切り。
import { now as nowIso } from '#lib/utils/now.ts';
import { asc, eq } from 'drizzle-orm';
import { getRequestDb } from '#lib/server/db/request.ts';
import { batchAll } from '#lib/server/db/utils.ts';
import type { RequestDb } from '#lib/server/repositories/matchStateStore.ts';
import { matchSnapshots, matches, rubbers, ties } from '#lib/server/db/schema.ts';
import { MatchStateSchema } from '#lib/domain/schemas.ts';
import { isTerminalRubberStatus } from '#lib/domain/matchStatus.ts';
import { calculateTieResult, tieMachine } from '#lib/domain/tieProgress.ts';
import { applyMatchCancellation } from '#lib/domain/scoring.ts';
import * as v from 'valibot';
import { recalculateTieResult } from './tieResultService';

export async function cutoffTie(tieId: string, now = nowIso()) {
	const db = getRequestDb();
	const tie = await db.query.ties.findFirst({ where: eq(ties.id, tieId) });
	if (!tie) throw new Error('対戦が見つかりません');
	tieMachine.transition(
		tie.status,
		'cutoff',
		tie.status === 'confirmed'
			? '確定済みの対戦は打ち切りできません'
			: '始まっている対戦だけ打ち切りできます'
	);

	const rubberRows = await db
		.select()
		.from(rubbers)
		.where(eq(rubbers.tieId, tieId))
		.orderBy(asc(rubbers.displayOrder));
	const currentResult = calculateTieResult(tie, rubberRows);
	if (!currentResult.winnerTeamId) {
		throw new Error('3勝到達後にのみ打ち切りできます');
	}

	const remainingRubbers = rubberRows.filter((rubber) => !isTerminalRubberStatus(rubber.status));
	if (remainingRubbers.length === 0) {
		throw new Error('打ち切りできる残りの種目がありません');
	}

	const ops: Parameters<typeof db.batch>[0][number][] = [];
	const affectedMatchIds: string[] = [];
	for (const rubber of remainingRubbers) {
		if (rubber.matchId) {
			affectedMatchIds.push(rubber.matchId);
			const { ops: matchOps } = await buildCancelMatchRubberOps(db, rubber.matchId, now);
			ops.push(...matchOps);
			continue;
		}

		ops.push(
			db
				.update(rubbers)
				.set({
					status: 'cancelled',
					winnerSide: null,
					updatedAt: now
				})
				.where(eq(rubbers.id, rubber.id))
		);
	}

	// 残り種目すべての更新を1つのバッチにまとめることで、途中の1件が失敗しても
	// 一部だけキャンセル済みという中途半端な状態を残さない
	await batchAll(db, ops);
	await recalculateTieResult(tieId, now, db);
	return { affectedMatchIds };
}

export async function cancelMatchRubber(matchId: string, now = nowIso()) {
	const db = getRequestDb();
	const { ops, tieId } = await buildCancelMatchRubberOps(db, matchId, now);

	await db.batch(ops);
	await recalculateTieResult(tieId, now);
}

async function buildCancelMatchRubberOps(db: RequestDb, matchId: string, now: string) {
	// db.batch の中の findFirst は、行がないと drizzle が落ちるので select … limit 1 にする
	const [[match], [snapshot]] = await db.batch([
		db.select().from(matches).where(eq(matches.id, matchId)).limit(1),
		db.select().from(matchSnapshots).where(eq(matchSnapshots.matchId, matchId)).limit(1)
	]);
	if (!match?.rubberId) throw new Error('この試合は種目と紐づいていません');

	const rubber = await db.query.rubbers.findFirst({ where: eq(rubbers.id, match.rubberId) });
	if (!rubber) throw new Error('種目が見つかりません');
	if (isTerminalRubberStatus(rubber.status)) {
		throw new Error('すでに終了している種目は打ち切りできません');
	}
	let nextSeqNo = 0;
	let stateJson = '{}';

	if (snapshot) {
		const state = applyMatchCancellation(
			v.parse(MatchStateSchema, JSON.parse(snapshot.stateJson)),
			now
		);
		nextSeqNo = state.lastSeqNo;
		stateJson = JSON.stringify(state);
	}

	const ops: ReturnType<typeof db.batch>[0] = [
		db.update(matches).set({ status: 'cancelled', updatedAt: now }).where(eq(matches.id, matchId)),
		db
			.update(rubbers)
			.set({ status: 'cancelled', updatedAt: now })
			.where(eq(rubbers.id, match.rubberId))
	];

	if (snapshot) {
		ops.push(
			db
				.update(matchSnapshots)
				.set({
					stateJson,
					seqNo: nextSeqNo,
					updatedAt: now
				})
				.where(eq(matchSnapshots.matchId, matchId))
		);
	}

	return { ops, tieId: rubber.tieId };
}
