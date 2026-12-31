import { applyScoreEvent } from '#lib/domain/scoring.ts';
import { isActiveMatchStatus, isTerminalMatchStatus } from '#lib/domain/matchStatus.ts';
import { isUndoableEventType } from '#lib/domain/undo.ts';
import { MatchStateSchema, ScoreEventInputSchema } from '#lib/domain/schemas.ts';
import type { MatchPlayer, MatchState, ScoreEventInput } from '#lib/domain/types.ts';
import * as v from 'valibot';
import { matchSidePlayers, matchSnapshots, matches, rubbers } from '#lib/server/db/schema.ts';
import {
	buildMatchServiceStateUpsert,
	buildMatchSnapshotUpsert,
	buildMatchUpdate,
	buildRubberUpdate,
	buildRankingTiebreakerUpdate,
	buildScoreEventInsert,
	buildUndoLinkInsert,
	type RequestDb
} from '#lib/server/repositories/matchStateStore.ts';
import {
	getLastEffectiveScoreEvent,
	getScoreEventByIdempotencyKey,
	getScoreEventBySeqNo,
	hasUndoLink
} from '#lib/server/repositories/scoreEventRepository.ts';
import { recalculateTieResult } from '#lib/server/services/tieResultService.ts';
import { asc, eq } from 'drizzle-orm';
import { errorMessage } from '#lib/utils/errorMessage.ts';

export type ApplyMatchActionParams = {
	matchId: string;
	input: ScoreEventInput;
	actorName?: string | null;
	actorUserId?: string | null;
	now: string;
	beforeState?: MatchState;
	players?: MatchPlayer[];
};

export async function applyMatchActionWithDb(
	db: RequestDb,
	params: ApplyMatchActionParams
): Promise<{ afterState: MatchState; input: ScoreEventInput }> {
	const { matchId, input: rawInput } = params;
	try {
		return await applyMatchActionWithDbImpl(db, params);
	} catch (err) {
		throw new Error(`[matchAction:${matchId}/${rawInput.type}] ${errorMessage(err, String(err))}`, {
			cause: err
		});
	}
}

async function applyMatchActionWithDbImpl(
	db: RequestDb,
	params: ApplyMatchActionParams
): Promise<{ afterState: MatchState; input: ScoreEventInput }> {
	const { matchId, actorName, actorUserId, now } = params;
	const duplicate = await getScoreEventByIdempotencyKey(matchId, params.input.idempotencyKey, db);
	if (duplicate) {
		const payload = parsePayload(duplicate.payloadJson);
		if (payload.afterState) {
			return {
				afterState: payload.afterState,
				input: payload.input ?? params.input
			};
		}
		throw new Error('Duplicate request but afterState is missing from stored payload');
	}

	const { beforeState, players, match } = await loadActionContext(db, params);
	const input = await prepareUndoInput(db, matchId, params.input);
	const afterState = applyScoreEvent({ state: beforeState, input, players, now });
	const eventId = crypto.randomUUID();
	const eventInsert = buildScoreEventInsert(db, {
		eventId,
		matchId,
		input,
		beforeState,
		afterState,
		actorName,
		actorUserId,
		now
	});
	const matchUpdate = buildMatchUpdate(db, afterState);
	const snapshotUpsert = buildMatchSnapshotUpsert(db, afterState);
	const serviceStateUpsert = buildMatchServiceStateUpsert(db, afterState);
	const rubberUpdate = match?.rubberId
		? buildRubberUpdate(db, match.rubberId, afterState, now)
		: null;
	const tiebreakerUpdate = match?.rankingTiebreakerId
		? buildRankingTiebreakerUpdate(db, match.rankingTiebreakerId, afterState, now)
		: null;

	const ops: Parameters<typeof db.batch>[0] = [
		eventInsert,
		matchUpdate,
		snapshotUpsert,
		serviceStateUpsert
	];
	const extra: (typeof ops)[number][] = [];
	if (rubberUpdate) extra.push(rubberUpdate);
	if (tiebreakerUpdate) extra.push(tiebreakerUpdate);
	if (input.type === 'undo' && input.targetSeqNo != null) {
		const targetEvent = await getScoreEventBySeqNo(matchId, input.targetSeqNo, db);
		if (!targetEvent) throw new Error('Undo target event not found after insert');
		extra.push(
			buildUndoLinkInsert(db, {
				matchId,
				undoEventId: eventId,
				targetEventId: targetEvent.id,
				targetSeqNo: input.targetSeqNo,
				createdAt: now
			})
		);
	}
	await db.batch([...ops, ...extra]);

	if (match?.rubberId && crossesTieRecalcBoundary(beforeState, afterState)) {
		const rubber = await db.query.rubbers.findFirst({ where: eq(rubbers.id, match.rubberId) });
		if (rubber) await recalculateTieResult(rubber.tieId, now, db);
	}

	return { afterState, input };
}

// rubbers.status は playing/interval/suspended をまとめて 'playing' として扱うため、
// 終局・進行中いずれかの境界をまたいだときに tie の集計を再計算する必要がある。
function crossesTieRecalcBoundary(beforeState: MatchState, afterState: MatchState): boolean {
	return (
		isTerminalMatchStatus(beforeState.status) !== isTerminalMatchStatus(afterState.status) ||
		isActiveMatchStatus(beforeState.status) !== isActiveMatchStatus(afterState.status)
	);
}

type ActionContext = {
	beforeState: MatchState;
	players: MatchPlayer[];
	match: typeof matches.$inferSelect | undefined;
};

// db.batch() で複数クエリを1つの D1 HTTP リクエストに統合するため、
// 不足しているデータの組み合わせごとに batch の形を変えている。
async function loadActionContext(
	db: RequestDb,
	params: ApplyMatchActionParams
): Promise<ActionContext> {
	const { matchId } = params;
	const needsState = !params.beforeState;
	const needsPlayers = !params.players;

	// db.batch の中では relational query(findFirst)を使わない。行がないと drizzle が
	// 結果の変換で落ちる(Cannot read properties of undefined)ため、select … limit 1 にする
	const matchQuery = db.select().from(matches).where(eq(matches.id, matchId)).limit(1);

	if (!needsState && !needsPlayers) {
		return {
			beforeState: params.beforeState!,
			players: params.players!,
			match: (await matchQuery)[0]
		};
	}

	const snapshotQuery = db
		.select({ stateJson: matchSnapshots.stateJson })
		.from(matchSnapshots)
		.where(eq(matchSnapshots.matchId, matchId))
		.limit(1);
	const playersQuery = db
		.select()
		.from(matchSidePlayers)
		.where(eq(matchSidePlayers.matchId, matchId))
		.orderBy(asc(matchSidePlayers.side), asc(matchSidePlayers.playerOrder));

	if (needsState && needsPlayers) {
		const [snapshot, rows, match] = await db.batch([snapshotQuery, playersQuery, matchQuery]);
		return {
			beforeState: parseSnapshotState(snapshot[0]),
			players: rows.map(toMatchPlayer),
			match: match[0]
		};
	}
	if (needsState) {
		const [snapshot, match] = await db.batch([snapshotQuery, matchQuery]);
		return {
			beforeState: parseSnapshotState(snapshot[0]),
			players: params.players!,
			match: match[0]
		};
	}
	const [rows, match] = await db.batch([playersQuery, matchQuery]);
	return { beforeState: params.beforeState!, players: rows.map(toMatchPlayer), match: match[0] };
}

function parseSnapshotState(snapshot: { stateJson: string } | undefined): MatchState {
	if (!snapshot) throw new Error('Match snapshot not found');
	return v.parse(MatchStateSchema, JSON.parse(snapshot.stateJson));
}

function toMatchPlayer(row: {
	id: string;
	side: 'A' | 'B';
	playerOrder: number;
	name: string;
	teamName: string | null;
}): MatchPlayer {
	if (row.playerOrder !== 1 && row.playerOrder !== 2) {
		throw new Error(`Invalid player order: ${row.playerOrder}`);
	}

	return {
		id: row.id,
		side: row.side,
		order: row.playerOrder,
		name: row.name,
		teamName: row.teamName
	};
}

async function prepareUndoInput(
	db: RequestDb,
	matchId: string,
	input: ScoreEventInput
): Promise<ScoreEventInput> {
	if (input.type !== 'undo') return input;

	// 取り消しは対象の直前の状態に戻すので、対象は「状態を変えた最後のイベント」に限る。
	// それより前を指すと、後のイベント(棄権など)までまとめて消えてしまう。
	// 棄権のあとに取り消すと、棄権だけが消えて直前の得点は残る。
	const lastEvent = await getLastEffectiveScoreEvent(matchId, db);
	if (!lastEvent) throw new Error('Undo target event not found');
	if (input.targetSeqNo !== undefined && input.targetSeqNo !== lastEvent.seqNo) {
		throw new Error('取り消せるのは直前の操作だけです');
	}
	const targetEvent =
		input.targetSeqNo === undefined
			? lastEvent
			: await getScoreEventBySeqNo(matchId, input.targetSeqNo, db);
	if (!targetEvent) throw new Error('Undo target event not found');
	if (!isUndoableEventType(targetEvent.eventType)) {
		throw new Error('Event cannot be undone');
	}
	if (
		['match_started', 'game_started'].includes(targetEvent.eventType) &&
		(targetEvent.scoreAAfter !== 0 || targetEvent.scoreBAfter !== 0)
	) {
		throw new Error('得点が記録されているため修正できません');
	}
	if (await hasUndoLink(matchId, targetEvent.seqNo, db)) {
		throw new Error('Target event has already been undone');
	}

	const payload = parsePayload(targetEvent.payloadJson);
	let beforeState = payload.beforeState;

	// rally_won events don't store beforeState to save space, but afterState of
	// the previous event is identical to beforeState of targetEvent.
	if (!beforeState && targetEvent.seqNo > 1) {
		const prevEvent = await getScoreEventBySeqNo(matchId, targetEvent.seqNo - 1, db);
		if (prevEvent) {
			beforeState = parsePayload(prevEvent.payloadJson).afterState;
		}
	}

	if (!beforeState) throw new Error('Undo target does not contain beforeState');
	return {
		...input,
		targetSeqNo: targetEvent.seqNo,
		restoreState: beforeState
	};
}

function parsePayload(payloadJson: string): {
	beforeState?: MatchState;
	afterState?: MatchState;
	input?: ScoreEventInput;
} {
	try {
		const raw = JSON.parse(payloadJson);
		if (typeof raw !== 'object' || raw === null) return {};

		const record = raw as Record<string, unknown>;
		const beforeState = record.beforeState
			? v.parse(MatchStateSchema, record.beforeState)
			: undefined;
		const afterState = record.afterState ? v.parse(MatchStateSchema, record.afterState) : undefined;
		const input = record.input ? v.parse(ScoreEventInputSchema, record.input) : undefined;

		return { beforeState, afterState, input };
	} catch (err) {
		console.error('matchActionCore: failed to parse score event payload', err);
		return {};
	}
}
