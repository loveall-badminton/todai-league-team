/// <reference types="@cloudflare/vitest-plugin/types" />

// 得点の書き込み(applyMatchActionWithDb)と公開用の読み出し(liveBoardService)を、
// マイグレーションを当てた本物の D1(workerd)で通して確かめる。
import { env } from 'cloudflare:workers';
import { beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import type { MatchPlayer, ScoreEventInput } from '#lib/domain/types.ts';
import { createCfTestDb, type CfTestDb } from '#lib/server/cfTestDb.ts';
import { matchSnapshots, rankingTiebreakers, rubbers, ties } from '#lib/server/db/schema.ts';

const mockState = vi.hoisted(() => ({
	db: null as CfTestDb['db'] | null
}));

vi.mock('#lib/server/db/request.ts', () => ({
	getRequestDb: () => {
		if (!mockState.db) throw new Error('test db is not initialized');
		return mockState.db;
	}
}));

import { applyMatchActionWithDb } from './matchActionCore';
import { createTieWithRubbers } from './tieService';
import { recalculateTieResult } from './tieResultService';
import { cancelMatchRubber } from './tieCancellationService';
import { getPublicRubbers, getTiePageData } from './liveBoardService';
import {
	createMatchWithPlayers,
	getMatchPlayers,
	getMatchState
} from '#lib/server/repositories/matchRepository.ts';
import { getScoreEvents } from '#lib/server/repositories/scoreEventRepository.ts';
import { createTeam } from '#lib/server/repositories/teamRepository.ts';
import { createTournament } from '#lib/server/repositories/tournamentRepository.ts';

let cfTestDb: CfTestDb;
const now = '2026-06-15T01:00:00.000Z';

beforeAll(() => {
	cfTestDb = createCfTestDb(env.DB);
});

beforeEach(async () => {
	mockState.db = cfTestDb.db;
	await cfTestDb.reset();
});

/** 対抗戦と、その 1 種目めに結び付いたダブルスの試合を作る */
async function seedTieMatch() {
	const teamA = await createTeam({ name: 'A大学', groupCode: 'A', now });
	const teamB = await createTeam({ name: 'B大学', groupCode: 'A', now });
	const tieId = await createTieWithRubbers({
		tieCode: 'A-1',
		phase: 'group_a',
		groupCode: 'A',
		teamAId: teamA,
		teamBId: teamB,
		scoringRuleId: 'GROUP_15',
		now
	});
	const db = cfTestDb.db;
	await db.update(ties).set({ status: 'playing' }).where(eq(ties.id, tieId));
	const [rubber] = await db
		.select()
		.from(rubbers)
		.where(eq(rubbers.tieId, tieId))
		.orderBy(rubbers.displayOrder);
	const tournamentId = await createTournament({
		name: 'Cup',
		venue: null,
		startsAt: now,
		endsAt: null,
		now
	});
	const matchId = await createMatchWithPlayers({
		tournamentId,
		courtId: null,
		discipline: 'WD',
		rubberId: rubber.id,
		players: [
			{ side: 'A', order: 1, name: 'A1', teamName: 'A大学' },
			{ side: 'A', order: 2, name: 'A2', teamName: 'A大学' },
			{ side: 'B', order: 1, name: 'B1', teamName: 'B大学' },
			{ side: 'B', order: 2, name: 'B2', teamName: 'B大学' }
		],
		now
	});
	await db.update(rubbers).set({ matchId, status: 'scheduled' }).where(eq(rubbers.id, rubber.id));
	const players = await getMatchPlayers(matchId);
	return { tieId, rubberId: rubber.id, matchId, players };
}

// union の各型から外す(Omit を union にそのまま使うと共通のプロパティしか残らない)
type ActionInput = ScoreEventInput extends infer T
	? T extends ScoreEventInput
		? Omit<T, 'idempotencyKey' | 'observedSeqNo'>
		: never
	: never;

let keyNo = 0;
function act(
	matchId: string,
	input: ActionInput & { idempotencyKey?: string; observedSeqNo: number },
	extra: { players?: MatchPlayer[]; actorName?: string } = {}
) {
	return applyMatchActionWithDb(cfTestDb.db, {
		matchId,
		input: { idempotencyKey: `key-${++keyNo}`, ...input } as ScoreEventInput,
		actorName: extra.actorName ?? '審判',
		now,
		players: extra.players
	});
}

function startInput(players: MatchPlayer[]) {
	return {
		type: 'match_started' as const,
		initialServerPlayerId: players.find((p) => p.side === 'A')!.id,
		initialReceiverPlayerId: players.find((p) => p.side === 'B')!.id
	};
}

async function rubberStatus(rubberId: string) {
	const rubber = await cfTestDb.db.query.rubbers.findFirst({ where: eq(rubbers.id, rubberId) });
	return { status: rubber?.status, winnerSide: rubber?.winnerSide };
}

describe('applyMatchActionWithDb on D1', () => {
	test('records a start and a point, reading the snapshot and players itself', async () => {
		const { matchId, rubberId, players } = await seedTieMatch();

		await act(matchId, { ...startInput(players), observedSeqNo: 0 });
		const { afterState } = await act(matchId, { type: 'rally_won', side: 'A', observedSeqNo: 1 });

		expect(afterState.games[0].score).toEqual({ A: 1, B: 0 });
		expect((await getMatchState(matchId)).lastSeqNo).toBe(2);
		const events = await getScoreEvents(matchId);
		expect(events.map((e) => [e.seqNo, e.eventType, e.actorName])).toEqual([
			[1, 'match_started', '審判'],
			[2, 'rally_won', '審判']
		]);
		expect(await rubberStatus(rubberId)).toEqual({ status: 'playing', winnerSide: null });
	});

	test('uses the given players and still reads the snapshot', async () => {
		const { matchId, players } = await seedTieMatch();

		const { afterState } = await act(
			matchId,
			{ ...startInput(players), observedSeqNo: 0 },
			{ players }
		);

		expect(afterState.status).toBe('playing');
	});

	test('a resend with the same key returns the recorded result and writes nothing', async () => {
		const { matchId, players } = await seedTieMatch();
		await act(matchId, { ...startInput(players), observedSeqNo: 0 });

		const first = await act(matchId, {
			type: 'rally_won',
			side: 'B',
			observedSeqNo: 1,
			idempotencyKey: 'same'
		});
		const again = await act(matchId, {
			type: 'rally_won',
			side: 'B',
			observedSeqNo: 1,
			idempotencyKey: 'same'
		});

		expect(again.afterState).toEqual(first.afterState);
		expect((await getScoreEvents(matchId)).length).toBe(2);
		expect((await getMatchState(matchId)).games[0].score).toEqual({ A: 0, B: 1 });
	});

	test('rejects an action made on a stale state (another device recorded first)', async () => {
		const { matchId, players } = await seedTieMatch();
		await act(matchId, { ...startInput(players), observedSeqNo: 0 });
		await act(matchId, { type: 'rally_won', side: 'A', observedSeqNo: 1 });

		await expect(act(matchId, { type: 'rally_won', side: 'B', observedSeqNo: 1 })).rejects.toThrow(
			'Observed seqNo 1 does not match 2'
		);
		expect((await getMatchState(matchId)).games[0].score).toEqual({ A: 1, B: 0 });
	});

	test('undo goes back one action at a time, down to before the start', async () => {
		const { matchId, rubberId, tieId, players } = await seedTieMatch();
		await act(matchId, { ...startInput(players), observedSeqNo: 0 });
		await act(matchId, { type: 'rally_won', side: 'A', observedSeqNo: 1 });

		const afterUndo = await act(matchId, { type: 'undo', observedSeqNo: 2 });
		expect(afterUndo.afterState.games[0].score).toEqual({ A: 0, B: 0 });
		expect(afterUndo.input).toMatchObject({ type: 'undo', targetSeqNo: 2 });

		// 取り消し済みのイベントを指しても、直前の操作でなければ断る
		await expect(act(matchId, { type: 'undo', targetSeqNo: 2, observedSeqNo: 3 })).rejects.toThrow(
			'取り消せるのは直前の操作だけです'
		);

		const beforeStart = await act(matchId, { type: 'undo', observedSeqNo: 3 });
		expect(beforeStart.afterState.status).toBe('scheduled');
		expect(await rubberStatus(rubberId)).toEqual({ status: 'scheduled', winnerSide: null });
		// 種目が予定に戻っても、始まっている対抗戦は進行中のまま
		const tie = await cfTestDb.db.query.ties.findFirst({ where: eq(ties.id, tieId) });
		expect(tie?.status).toBe('playing');

		await expect(act(matchId, { type: 'undo', observedSeqNo: 4 })).rejects.toThrow(
			'Undo target event not found'
		);
	});

	test('a retirement updates the rubber and the tie, and undoing it keeps the point', async () => {
		const { matchId, rubberId, tieId, players } = await seedTieMatch();
		await act(matchId, { ...startInput(players), observedSeqNo: 0 });
		await act(matchId, { type: 'rally_won', side: 'A', observedSeqNo: 1 });

		await act(matchId, { type: 'side_retired', side: 'A', reason: 'injury', observedSeqNo: 2 });
		expect(await rubberStatus(rubberId)).toEqual({ status: 'finished', winnerSide: 'B' });
		const decided = await cfTestDb.db.query.ties.findFirst({ where: eq(ties.id, tieId) });
		expect(decided).toMatchObject({ teamScoreA: 0, teamScoreB: 1, status: 'playing' });

		const { afterState } = await act(matchId, { type: 'undo', observedSeqNo: 3 });
		expect(afterState).toMatchObject({ status: 'playing', winnerSide: null });
		expect(afterState.games[0].score).toEqual({ A: 1, B: 0 });
		expect(await rubberStatus(rubberId)).toEqual({ status: 'playing', winnerSide: null });
		const reopened = await cfTestDb.db.query.ties.findFirst({ where: eq(ties.id, tieId) });
		expect(reopened).toMatchObject({ teamScoreA: 0, teamScoreB: 0 });
	});

	test('a let is not an undo target: undo skips it and removes the point before', async () => {
		const { matchId, players } = await seedTieMatch();
		await act(matchId, { ...startInput(players), observedSeqNo: 0 });
		await act(matchId, { type: 'rally_won', side: 'B', observedSeqNo: 1 });
		await act(matchId, { type: 'let_called', reason: 'other', observedSeqNo: 2 });

		const { afterState, input } = await act(matchId, { type: 'undo', observedSeqNo: 3 });

		expect(input).toMatchObject({ targetSeqNo: 2 });
		expect(afterState.games[0].score).toEqual({ A: 0, B: 0 });
	});

	test('fails clearly when the match has no snapshot', async () => {
		await expect(
			applyMatchActionWithDb(cfTestDb.db, {
				matchId: 'missing',
				input: { type: 'rally_won', side: 'A', observedSeqNo: 0, idempotencyKey: 'k' },
				now
			})
		).rejects.toThrow('Match snapshot not found');
	});

	test('other services report a missing row instead of crashing in the batch', async () => {
		await expect(recalculateTieResult('missing', now, cfTestDb.db)).rejects.toThrow(
			'Tie not found'
		);
		await expect(cancelMatchRubber('missing')).rejects.toThrow('この試合は種目と紐づいていません');
	});

	test('a paper result finishes the match, updates the rubber and can be undone', async () => {
		const { matchId, rubberId, players } = await seedTieMatch();
		await act(matchId, { ...startInput(players), observedSeqNo: 0 });
		await act(matchId, { type: 'rally_won', side: 'B', observedSeqNo: 1 });

		// 紙では第1ゲームを B が、残りを A が取った
		const { afterState } = await act(
			matchId,
			{
				type: 'result_entered',
				games: [
					{ A: 18, B: 21 },
					{ A: 21, B: 9 },
					{ A: 23, B: 21 }
				],
				observedSeqNo: 2
			},
			{ actorName: '運営' }
		);
		expect(afterState).toMatchObject({ status: 'finished', winnerSide: 'A', currentGameNo: 3 });
		expect(await rubberStatus(rubberId)).toEqual({ status: 'finished', winnerSide: 'A' });
		const events = await getScoreEvents(matchId);
		expect(events.at(-1)).toMatchObject({ eventType: 'result_entered', actorName: '運営' });

		const undone = await act(matchId, { type: 'undo', observedSeqNo: 3 });
		expect(undone.afterState).toMatchObject({ status: 'playing', winnerSide: null });
		expect(undone.afterState.games[0].score).toEqual({ A: 0, B: 1 });
		expect(await rubberStatus(rubberId)).toEqual({ status: 'playing', winnerSide: null });
	});

	test('a ranking tiebreaker follows its match: winner on the result, cleared on undo', async () => {
		const teamA = await createTeam({ name: 'A大学', groupCode: 'A', now });
		const teamB = await createTeam({ name: 'B大学', groupCode: 'A', now });
		await cfTestDb.db.insert(rankingTiebreakers).values({
			id: 'tb-1',
			groupCode: 'A',
			reason: '同率1位',
			teamAId: teamA,
			teamBId: teamB,
			createdAt: now,
			updatedAt: now
		});
		const tournamentId = await createTournament({
			name: 'Cup',
			venue: null,
			startsAt: now,
			endsAt: null,
			now
		});
		const matchId = await createMatchWithPlayers({
			tournamentId,
			courtId: null,
			discipline: 'WD',
			rankingTiebreakerId: 'tb-1',
			players: [
				{ side: 'A', order: 1, name: 'A1', teamName: 'A大学' },
				{ side: 'A', order: 2, name: 'A2', teamName: 'A大学' },
				{ side: 'B', order: 1, name: 'B1', teamName: 'B大学' },
				{ side: 'B', order: 2, name: 'B2', teamName: 'B大学' }
			],
			now
		});
		const players = await getMatchPlayers(matchId);
		const tiebreaker = () =>
			cfTestDb.db.query.rankingTiebreakers.findFirst({ where: eq(rankingTiebreakers.id, 'tb-1') });

		await act(matchId, { ...startInput(players), observedSeqNo: 0 });
		expect(await tiebreaker()).toMatchObject({ status: 'playing', winnerTeamId: null });

		await act(matchId, {
			type: 'result_entered',
			games: [
				{ A: 9, B: 21 },
				{ A: 14, B: 21 }
			],
			observedSeqNo: 1
		});
		expect(await tiebreaker()).toMatchObject({ status: 'finished', winnerTeamId: teamB });

		await act(matchId, { type: 'undo', observedSeqNo: 2 });
		expect(await tiebreaker()).toMatchObject({ status: 'playing', winnerTeamId: null });
	});

	test('a paper result that does not finish the match is refused and changes nothing', async () => {
		const { matchId } = await seedTieMatch();
		await expect(
			act(matchId, { type: 'result_entered', games: [{ A: 21, B: 9 }], observedSeqNo: 0 })
		).rejects.toThrow('勝敗が決まっていません');
		expect((await getMatchState(matchId)).status).toBe('scheduled');
		expect(await getScoreEvents(matchId)).toEqual([]);
	});
});

describe('liveBoardService reads on D1', () => {
	test('shows the rubbers of a tie with the live score from the snapshot', async () => {
		const { matchId, tieId, players } = await seedTieMatch();
		await act(matchId, { ...startInput(players), observedSeqNo: 0 });
		await act(matchId, { type: 'rally_won', side: 'A', observedSeqNo: 1 });

		const page = await getTiePageData(tieId);

		expect(page?.tie).toMatchObject({ id: tieId, teamAName: 'A大学', teamBName: 'B大学' });
		expect(page?.rubbers).toHaveLength(5);
		const live = page!.rubbers.find((rubber) => rubber.matchId === matchId)!;
		expect(live).toMatchObject({ matchStatus: 'playing', lastSeqNo: 2 });
		expect(live.gameDetails[0]).toMatchObject({ gameNo: 1, scoreA: 1, scoreB: 0 });
		expect(await getPublicRubbers(tieId)).toHaveLength(5);
	});

	test('returns nothing for an unknown tie', async () => {
		expect(await getTiePageData('missing')).toBeNull();
		expect(await getPublicRubbers('missing')).toEqual([]);
	});

	test('skips a broken snapshot instead of failing the page', async () => {
		const { matchId, tieId } = await seedTieMatch();
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		await cfTestDb.db
			.update(matchSnapshots)
			.set({ stateJson: '{not json' })
			.where(eq(matchSnapshots.matchId, matchId));

		const page = await getTiePageData(tieId);
		expect(page?.rubbers.find((rubber) => rubber.matchId === matchId)?.gameDetails).toEqual([]);

		await cfTestDb.db
			.update(matchSnapshots)
			.set({ stateJson: JSON.stringify({ unexpected: true }) })
			.where(eq(matchSnapshots.matchId, matchId));
		await getTiePageData(tieId);

		expect(warn).toHaveBeenCalledTimes(2);
		warn.mockRestore();
	});
});
