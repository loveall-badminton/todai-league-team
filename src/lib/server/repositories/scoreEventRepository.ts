import { and, asc, desc, eq, isNull, notInArray } from 'drizzle-orm';
import { SKIPPED_FOR_UNDO_EVENT_TYPES } from '#lib/domain/undo.ts';
import { getRequestDb } from '#lib/server/db/request.ts';
import type { MatchState, ScoreEventInput, Side } from '#lib/domain/types.ts';
import type { RequestDb } from './matchStateStore';
import { scoreEventUndoLinks, scoreEvents } from '#lib/server/db/schema.ts';
import { buildScoreEventInsert, buildUndoLinkInsert } from './matchStateStore';

export type ScoreEvent = typeof scoreEvents.$inferSelect;

export interface InsertScoreEventParams {
	id: string;
	matchId: string;
	seqNo: number;
	eventType: ScoreEvent['eventType'];
	side?: Side | null;
	gameNo?: number | null;
	beforeState: MatchState;
	afterState: MatchState;
	input: ScoreEventInput;
	targetSeqNo?: number | null;
	reason?: string | null;
	actorName?: string | null;
	createdAt: string;
}

export async function insertScoreEvent(params: InsertScoreEventParams): Promise<void> {
	const db = await getRequestDbOrThrow();
	await buildScoreEventInsert(db, {
		eventId: params.id,
		matchId: params.matchId,
		input: params.input,
		beforeState: params.beforeState,
		afterState: params.afterState,
		actorName: params.actorName,
		now: params.createdAt,
		seqNo: params.seqNo,
		eventType: params.eventType,
		side: params.side,
		gameNo: params.gameNo,
		targetSeqNo: params.targetSeqNo,
		reason: params.reason
	});
}

export async function getScoreEvents(matchId: string): Promise<ScoreEvent[]> {
	const db = await getRequestDbOrThrow();
	return db
		.select()
		.from(scoreEvents)
		.where(eq(scoreEvents.matchId, matchId))
		.orderBy(asc(scoreEvents.seqNo));
}

export async function getScoreEventBySeqNo(
	matchId: string,
	seqNo: number,
	dbParam?: RequestDb
): Promise<ScoreEvent | null> {
	const db = await getRequestDbOrThrow(dbParam);
	const event = await db.query.scoreEvents.findFirst({
		where: and(eq(scoreEvents.matchId, matchId), eq(scoreEvents.seqNo, seqNo))
	});
	return event ?? null;
}

export async function getScoreEventByIdempotencyKey(
	matchId: string,
	idempotencyKey: string,
	dbParam?: RequestDb
): Promise<ScoreEvent | null> {
	const db = await getRequestDbOrThrow(dbParam);
	const event = await db.query.scoreEvents.findFirst({
		where: and(eq(scoreEvents.matchId, matchId), eq(scoreEvents.idempotencyKey, idempotencyKey))
	});
	return event ?? null;
}

const undoableColumns = {
	id: scoreEvents.id,
	matchId: scoreEvents.matchId,
	seqNo: scoreEvents.seqNo,
	eventType: scoreEvents.eventType,
	payloadJson: scoreEvents.payloadJson,
	scoreAAfter: scoreEvents.scoreAAfter,
	scoreBAfter: scoreEvents.scoreBAfter,
	idempotencyKey: scoreEvents.idempotencyKey,
	createdAt: scoreEvents.createdAt
} as const;

export type UndoableScoreEvent = Pick<ScoreEvent, keyof typeof undoableColumns>;

/**
 * まだ取り消されていない、状態を変えた最後のイベント(取り消しの候補)。
 * 取り消しイベント自体と、SKIPPED_FOR_UNDO_EVENT_TYPES(let_called、承認と承認解除)は除く。
 * 取り消せる種類かどうかは呼び出し側が判定する(棄権などの後では取り消せない)。
 */
export async function getLastEffectiveScoreEvent(
	matchId: string,
	dbParam?: RequestDb
): Promise<UndoableScoreEvent | null> {
	const db = await getRequestDbOrThrow(dbParam);
	// LEFT JOIN + IS NULL で未キャンセルの最新イベントだけを取得する。
	const [row] = await db
		.select(undoableColumns)
		.from(scoreEvents)
		.leftJoin(
			scoreEventUndoLinks,
			and(
				eq(scoreEventUndoLinks.matchId, scoreEvents.matchId),
				eq(scoreEventUndoLinks.targetSeqNo, scoreEvents.seqNo)
			)
		)
		.where(
			and(
				eq(scoreEvents.matchId, matchId),
				notInArray(scoreEvents.eventType, ['undo_applied', ...SKIPPED_FOR_UNDO_EVENT_TYPES]),
				isNull(scoreEventUndoLinks.targetSeqNo)
			)
		)
		.orderBy(desc(scoreEvents.seqNo))
		.limit(1);
	return row ?? null;
}

export async function hasUndoLink(
	matchId: string,
	targetSeqNo: number,
	dbParam?: RequestDb
): Promise<boolean> {
	const db = await getRequestDbOrThrow(dbParam);
	const link = await db.query.scoreEventUndoLinks.findFirst({
		where: and(
			eq(scoreEventUndoLinks.matchId, matchId),
			eq(scoreEventUndoLinks.targetSeqNo, targetSeqNo)
		)
	});
	return Boolean(link);
}

export async function insertUndoLink(params: {
	matchId: string;
	undoEventId: string;
	targetEventId: string;
	targetSeqNo: number;
	createdAt: string;
}): Promise<void> {
	const db = await getRequestDbOrThrow();
	await buildUndoLinkInsert(db, params);
}

async function getRequestDbOrThrow(dbParam?: RequestDb): Promise<RequestDb> {
	if (dbParam) return dbParam;
	return getRequestDb();
}
