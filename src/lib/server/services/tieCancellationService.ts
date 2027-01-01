// 種目のキャンセルと、勝敗が決まった対抗戦の残り種目の打ち切り。
import { now as nowIso } from '#lib/utils/now.ts';
import { asc, eq } from 'drizzle-orm';
import { getRequestDb } from '#lib/server/db/request.ts';
import { batchAll } from '#lib/server/db/utils.ts';
import { expectStatus } from '#lib/server/db/statusGuard.ts';
import type { RequestDb } from '#lib/server/repositories/matchStateStore.ts';
import { matchSnapshots, matches, rubbers, ties } from '#lib/server/db/schema.ts';
import { MatchStateSchema } from '#lib/domain/schemas.ts';
import { matchMachine, rubberMachine } from '#lib/domain/matchStatus.ts';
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
		tie.status === 'confirmed' ? '確定済みの対戦は打ち切りできません' : undefined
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

	const remainingRubbers = rubberRows.filter((rubber) =>
		rubberMachine.can(rubber.status, 'cancel')
	);
	if (remainingRubbers.length === 0) {
		throw new Error('打ち切りできる残りの種目がありません');
	}

	// 読んだあとに対抗戦の状態が変わっていたら断る(種目ごとの確かめは下で入れる)
	const ops: Parameters<typeof db.batch>[0][number][] = [expectStatus(db, ties, tieId, tie.status)];
	const affectedMatchIds: string[] = [];
	for (const rubber of remainingRubbers) {
		if (rubber.matchId) {
			affectedMatchIds.push(rubber.matchId);
			const { ops: matchOps } = await buildCancelMatchRubberOps(db, rubber.matchId, now);
			ops.push(...matchOps);
			continue;
		}

		ops.push(
			expectStatus(db, rubbers, rubber.id, rubber.status),
			db
				.update(rubbers)
				.set({
					status: rubberMachine.transition(rubber.status, 'cancel'),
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

	await batchAll(db, ops);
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
	const cancelledRubber = rubberMachine.transition(rubber.status, 'cancel');
	// 試合の状態も表で決める。スナップショットがなければ、まだ始まっていない試合
	const cancelledState = snapshot
		? applyMatchCancellation(v.parse(MatchStateSchema, JSON.parse(snapshot.stateJson)), now)
		: null;
	const cancelledMatch = cancelledState?.status ?? matchMachine.transition('scheduled', 'cancel');
	const nextSeqNo = cancelledState?.lastSeqNo ?? 0;
	const stateJson = cancelledState ? JSON.stringify(cancelledState) : '{}';

	// 読んだあとに得点や打ち切りが入っていたら断る
	const ops: Parameters<typeof db.batch>[0][number][] = [
		expectStatus(db, matches, matchId, match.status),
		expectStatus(db, rubbers, rubber.id, rubber.status),
		db
			.update(matches)
			.set({ status: cancelledMatch, updatedAt: now })
			.where(eq(matches.id, matchId)),
		db
			.update(rubbers)
			.set({ status: cancelledRubber, updatedAt: now })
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
