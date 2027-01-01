// 種目(rubber)の試合(match)をオーダーから作る。
// 対戦開始時の一括作成(startTie)と、種目ごとの作成(createMatchFromRubber)で共有する。
import { now as nowIso } from '#lib/utils/now.ts';
import { rubberMachine } from '#lib/domain/matchStatus.ts';
import { eq, inArray } from 'drizzle-orm';
import { getRequestDb } from '#lib/server/db/request.ts';
import { batchAll } from '#lib/server/db/utils.ts';
import { expectStatus } from '#lib/server/db/statusGuard.ts';
import {
	buildCreateMatchWithPlayersStatements,
	type CreateMatchWithPlayersInput
} from '#lib/server/repositories/matchRepository.ts';
import type { RequestDb } from '#lib/server/repositories/matchStateStore.ts';
import {
	lineupItems,
	lineupSubmissions,
	rubbers,
	scoringRules,
	teamPlayers,
	teams,
	ties
} from '#lib/server/db/schema.ts';
import {
	INTERNAL_TOURNAMENT_ID,
	ensureInternalTournament,
	scoringConfigFromRule
} from './tokyoLeagueSetupService';

type Side = 'A' | 'B';
type LineupSubmission = typeof lineupSubmissions.$inferSelect;
type MatchPlayers = CreateMatchWithPlayersInput['players'];

/** 種目コードと側から、その側の 2 選手を返す。オーダーや選手が欠けていれば throw する */
export type RubberPlayersResolver = (rubberCode: string, side: Side) => MatchPlayers;

/**
 * 提出済みオーダーの選手・チーム名を読み込み、種目ごとの選手を引けるようにする。
 * submissions は使ってよいオーダーだけ(側ごとに 1 件)を渡す。
 */
export async function loadRubberPlayers(
	db: RequestDb,
	submissions: LineupSubmission[]
): Promise<RubberPlayersResolver> {
	const submissionIds = submissions.map((submission) => submission.id);
	const teamIds = [...new Set(submissions.map((submission) => submission.teamId))];
	const lineupRows =
		submissionIds.length > 0
			? await db.select().from(lineupItems).where(inArray(lineupItems.submissionId, submissionIds))
			: [];
	const teamRows =
		teamIds.length > 0 ? await db.select().from(teams).where(inArray(teams.id, teamIds)) : [];
	const playerIds = [...new Set(lineupRows.flatMap((row) => [row.player1Id, row.player2Id]))];
	const playerRows =
		playerIds.length > 0
			? await db.select().from(teamPlayers).where(inArray(teamPlayers.id, playerIds))
			: [];

	const playerById = new Map(playerRows.map((player) => [player.id, player]));
	const teamNameById = new Map(teamRows.map((team) => [team.id, team.name]));
	const submissionBySide = new Map(submissions.map((submission) => [submission.side, submission]));
	const lineupBySubmissionIdAndCode = new Map(
		lineupRows.map((row) => [`${row.submissionId}:${row.rubberCode}`, row])
	);

	return (rubberCode, side) => {
		const submission = submissionBySide.get(side);
		if (!submission) throw new Error(`${side}側のオーダーがありません`);
		const lineup = lineupBySubmissionIdAndCode.get(`${submission.id}:${rubberCode}`);
		if (!lineup) throw new Error(`${rubberCode}のオーダーがありません`);
		const player1 = playerById.get(lineup.player1Id);
		const player2 = playerById.get(lineup.player2Id);
		if (!player1 || !player2) throw new Error('選手が見つかりません');
		const teamName = teamNameById.get(submission.teamId) ?? null;
		return [
			{ side, order: 1, name: player1.name, teamName },
			{ side, order: 2, name: player2.name, teamName }
		];
	};
}

/** 種目の試合を作る入力。両側の選手は resolvePlayers から引く */
export function buildRubberMatchInput(params: {
	tie: typeof ties.$inferSelect;
	rubber: typeof rubbers.$inferSelect;
	scoringRule: typeof scoringRules.$inferSelect;
	resolvePlayers: RubberPlayersResolver;
	now: string;
}): CreateMatchWithPlayersInput {
	const { tie, rubber, scoringRule, resolvePlayers, now } = params;
	return {
		tournamentId: INTERNAL_TOURNAMENT_ID,
		courtId: null,
		discipline: rubber.discipline,
		eventName: tie.tieCode,
		category: tie.roundLabel,
		roundName: rubber.code,
		rubberId: rubber.id,
		scoringRuleId: rubber.scoringRuleId,
		scoring: scoringConfigFromRule(scoringRule),
		players: [...resolvePlayers(rubber.code, 'A'), ...resolvePlayers(rubber.code, 'B')],
		now
	};
}

/** 公開済みのオーダーから、種目 1 つ分の試合を作る。作成済みならその ID を返す */
export async function createMatchFromRubber(rubberId: string, now = nowIso()): Promise<string> {
	const db = getRequestDb();

	const rubber = await db.query.rubbers.findFirst({ where: eq(rubbers.id, rubberId) });
	if (!rubber) throw new Error('種目が見つかりません');
	if (rubber.matchId) return rubber.matchId;
	const scheduled = rubberMachine.transition(rubber.status, 'prepare');

	// db.batch の中の findFirst は、行がないと drizzle が落ちるので select … limit 1 にする
	const [[tie], submissions, [scoringRule]] = await db.batch([
		db.select().from(ties).where(eq(ties.id, rubber.tieId)).limit(1),
		db.select().from(lineupSubmissions).where(eq(lineupSubmissions.tieId, rubber.tieId)),
		db.select().from(scoringRules).where(eq(scoringRules.id, rubber.scoringRuleId)).limit(1)
	]);

	if (!tie) throw new Error('Tie not found');
	if (!tie.lineupsRevealedAt) throw new Error('オーダー公開後にmatchを作成できます');
	if (!scoringRule) throw new Error('Scoring rule not found');

	const revealed = submissions.filter((submission) => submission.status === 'revealed');
	for (const side of ['A', 'B'] as const) {
		if (!revealed.some((submission) => submission.side === side)) {
			throw new Error(`${side}側のオーダーが公開されていません`);
		}
	}
	const resolvePlayers = await loadRubberPlayers(db, revealed);
	const input = buildRubberMatchInput({ tie, rubber, scoringRule, resolvePlayers, now });

	await ensureInternalTournament(now);
	// 試合の作成と種目の書き換えを 1 つの batch にする。同時に 2 回押されたら、あとの方は断る
	// (試合が 2 つ作られないように)
	const { matchId, statements } = buildCreateMatchWithPlayersStatements(db, input);
	await batchAll(db, [
		expectStatus(db, rubbers, rubber.id, rubber.status),
		...statements,
		db
			.update(rubbers)
			.set({ matchId, status: scheduled, updatedAt: now })
			.where(eq(rubbers.id, rubber.id))
	]);
	return matchId;
}
