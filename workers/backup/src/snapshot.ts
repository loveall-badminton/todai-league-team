import { and, asc, desc, eq, notInArray, sql } from 'drizzle-orm';
import { drizzle, type DrizzleD1Database } from 'drizzle-orm/d1';
import { alias } from 'drizzle-orm/sqlite-core';
// アプリと同じスキーマで読む。列の名前や型が変わったら、ここで型エラーになる
import {
	courts,
	lineupItems,
	lineupSubmissions,
	matchSidePlayers,
	matchSides,
	matchSnapshots,
	matches,
	rubbers,
	scoreEvents,
	teamPlayers,
	teams,
	ties,
	tournaments
} from '../../../src/lib/server/db/schema';
import { TERMINAL_MATCH_STATUSES } from '../../../src/lib/domain/matchStatus';
import type {
	BackupState,
	CourtRow,
	EventRow,
	LineupRow,
	MatchRow,
	MatchSidePlayerRow,
	MatchSideRow,
	MatchSnapshotRow,
	RubberRow,
	ScoresheetEventRow,
	TeamRow,
	TieRow
} from './types';

export type BackupDb = DrizzleD1Database;

export function backupDb(d1: D1Database): BackupDb {
	return drizzle(d1);
}

interface TournamentRow {
	id: string;
	name: string;
}

export async function resolveTournament(
	db: BackupDb,
	tournamentId?: string
): Promise<TournamentRow> {
	const columns = { id: tournaments.id, name: tournaments.name };
	if (tournamentId) {
		const row = await db
			.select(columns)
			.from(tournaments)
			.where(eq(tournaments.id, tournamentId))
			.get();
		if (row) return row;
		throw new Error(`tournament not found: ${tournamentId}`);
	}

	const row = await db
		.select(columns)
		.from(tournaments)
		.where(sql`${tournaments.status} IN ('running', 'published')`)
		.orderBy(
			sql`CASE ${tournaments.status} WHEN 'running' THEN 0 ELSE 1 END`,
			desc(tournaments.startsAt),
			desc(tournaments.createdAt)
		)
		.get();
	if (row) return row;

	const fallback = await db
		.select(columns)
		.from(tournaments)
		.orderBy(desc(tournaments.createdAt))
		.get();
	if (fallback) return fallback;
	throw new Error('no tournament found');
}

/** score_events の rowid。大会全体の通し番号として使う */
const eventGlobalId = sql<number>`${scoreEvents}.rowid`;

/**
 * イベントの大会。matches と JOIN せず相関サブクエリにするのは、読む行数を抑えるため。
 *
 * score_events は大会でいちばん大きい表。matches と JOIN すると、大会の試合ごとに全イベントを
 * 読んでから並べ替えるので、1回で全行を読んでいた(2分ごとの定期生成で D1 の無料枠を使い切った
 * 一因)。相関サブクエリにすると、rowid の大きい方から読んで、必要な件数がそろったところで止まる。
 * backupSnapshot.cf.test.ts が読む行数を確かめている。
 */
const eventTournamentId = sql`(SELECT ${matches.tournamentId} FROM ${matches} WHERE ${matches.id} = ${scoreEvents.matchId})`;

/** 大会の直近 500 件のイベント(新しい順) */
export function recentEventsQuery(db: BackupDb, tournamentId: string) {
	return db
		.select({
			global_id: eventGlobalId,
			id: scoreEvents.id,
			match_id: scoreEvents.matchId,
			seq_no: scoreEvents.seqNo,
			event_type: scoreEvents.eventType,
			side: scoreEvents.side,
			game_no: scoreEvents.gameNo,
			score_a_after: scoreEvents.scoreAAfter,
			score_b_after: scoreEvents.scoreBAfter,
			actor_name: scoreEvents.actorName,
			created_at: scoreEvents.createdAt
		})
		.from(scoreEvents)
		.where(sql`${eventTournamentId} = ${tournamentId}`)
		.orderBy(desc(eventGlobalId))
		.limit(500);
}

/** 大会のいちばん新しいイベント。その通し番号が、パケットがどこまでの記録を含むかの目印になる */
export function lastEventIdQuery(db: BackupDb, tournamentId: string) {
	return db
		.select({ id: eventGlobalId })
		.from(scoreEvents)
		.where(sql`${eventTournamentId} = ${tournamentId}`)
		.orderBy(desc(eventGlobalId))
		.limit(1);
}

/**
 * 前回の生成から何か変わったかを安く見るための目印。定期の見回り(cron)が、変わっていたときだけ
 * 作り直すのに使う。score_events は rowid の最大値なので1行で済み、ほかは小さい表の更新時刻。
 */
export async function readChangeMarker(d1: D1Database): Promise<string> {
	const row = await backupDb(d1).get<{ marker: string }>(
		sql`SELECT (SELECT COALESCE(MAX(rowid), 0) FROM ${scoreEvents})
		        || '|' || (SELECT COALESCE(MAX(${ties.updatedAt}), '') FROM ${ties})
		        || '|' || (SELECT COALESCE(MAX(${matches.updatedAt}), '') FROM ${matches})
		        || '|' || (SELECT COALESCE(MAX(${lineupSubmissions.updatedAt}), '') FROM ${lineupSubmissions})
		        || '|' || (SELECT COUNT(*) FROM ${ties})
		        || '|' || (SELECT COUNT(*) || '/' || COALESCE(MAX(${teams.updatedAt}), '') FROM ${teams}) AS marker`
	);
	return row?.marker ?? '';
}

export async function collectSnapshot(d1: D1Database, tournamentId?: string): Promise<BackupState> {
	const db = backupDb(d1);
	const tournament = await resolveTournament(db, tournamentId);
	const teamA = alias(teams, 'ta');
	const teamB = alias(teams, 'tb');
	const player1 = alias(teamPlayers, 'p1');
	const player2 = alias(teamPlayers, 'p2');
	const inTournament = eq(matches.tournamentId, tournament.id);

	const [
		teamRows,
		tieRows,
		rubberRows,
		courtRows,
		matchRows,
		matchSideRows,
		matchSidePlayerRows,
		matchSnapshotRows,
		lineupRows,
		scoresheetEventRows,
		recentEventRows,
		lastEventRows
	] = await db.batch([
		db
			.select({
				id: teams.id,
				name: teams.name,
				short_name: teams.shortName,
				group_code: teams.groupCode,
				status: teams.status,
				display_order: teams.displayOrder
			})
			.from(teams)
			.orderBy(asc(teams.displayOrder), asc(teams.name)),
		db
			.select({
				id: ties.id,
				tie_code: ties.tieCode,
				phase: ties.phase,
				group_code: ties.groupCode,
				round_label: ties.roundLabel,
				status: ties.status,
				team_score_a: ties.teamScoreA,
				team_score_b: ties.teamScoreB,
				winner_team_id: ties.winnerTeamId,
				display_order: ties.displayOrder,
				scheduled_start_at: ties.scheduledStartAt,
				venue: ties.venue,
				court_block_code: ties.courtBlockCode,
				operation_note: ties.operationNote,
				team_a_id: ties.teamAId,
				team_b_id: ties.teamBId,
				team_a_name: teamA.name,
				team_b_name: teamB.name
			})
			.from(ties)
			.leftJoin(teamA, eq(teamA.id, ties.teamAId))
			.leftJoin(teamB, eq(teamB.id, ties.teamBId))
			.orderBy(asc(ties.displayOrder), asc(ties.tieCode)),
		db
			.select({
				id: rubbers.id,
				tie_id: rubbers.tieId,
				code: rubbers.code,
				discipline: rubbers.discipline,
				display_order: rubbers.displayOrder,
				match_id: rubbers.matchId,
				status: rubbers.status,
				winner_side: rubbers.winnerSide
			})
			.from(rubbers)
			.orderBy(asc(rubbers.tieId), asc(rubbers.displayOrder)),
		db
			.select({
				id: courts.id,
				name: courts.name,
				display_order: courts.displayOrder,
				status: courts.status
			})
			.from(courts)
			.where(eq(courts.tournamentId, tournament.id))
			.orderBy(asc(courts.displayOrder), asc(courts.name)),
		db
			.select({
				id: matches.id,
				court_id: matches.courtId,
				court_name: courts.name,
				discipline: matches.discipline,
				status: matches.status,
				current_game_no: matches.currentGameNo,
				current_score_a: matches.currentScoreA,
				current_score_b: matches.currentScoreB,
				games_won_a: matches.gamesWonA,
				games_won_b: matches.gamesWonB,
				winner_side: matches.winnerSide,
				current_serving_side: matches.currentServingSide,
				last_seq_no: matches.lastSeqNo,
				rubber_id: matches.rubberId,
				match_no: matches.matchNo,
				display_order: matches.displayOrder,
				event_name: matches.eventName,
				round_name: matches.roundName,
				scheduled_start_at: matches.scheduledStartAt,
				actual_start_at: matches.actualStartAt,
				actual_end_at: matches.actualEndAt
			})
			.from(matches)
			.leftJoin(courts, eq(courts.id, matches.courtId))
			.where(inTournament)
			.orderBy(asc(matches.displayOrder), asc(matches.id)),
		db
			.select({
				match_id: matchSides.matchId,
				side: matchSides.side,
				display_name: matchSides.displayName
			})
			.from(matchSides)
			.innerJoin(matches, eq(matches.id, matchSides.matchId))
			.where(inTournament),
		db
			.select({
				id: matchSidePlayers.id,
				match_id: matchSidePlayers.matchId,
				side: matchSidePlayers.side,
				player_order: matchSidePlayers.playerOrder,
				name: matchSidePlayers.name,
				team_name: matchSidePlayers.teamName
			})
			.from(matchSidePlayers)
			.innerJoin(matches, eq(matches.id, matchSidePlayers.matchId))
			.where(inTournament)
			.orderBy(
				asc(matchSidePlayers.matchId),
				asc(matchSidePlayers.side),
				asc(matchSidePlayers.playerOrder)
			),
		db
			.select({ match_id: matchSnapshots.matchId, state_json: matchSnapshots.stateJson })
			.from(matchSnapshots)
			.innerJoin(matches, eq(matches.id, matchSnapshots.matchId))
			.where(inTournament),
		// オーダー(未公開の draft/submitted も含む — このパケットは本部専用)
		db
			.select({
				tie_id: lineupSubmissions.tieId,
				side: lineupSubmissions.side,
				status: lineupSubmissions.status,
				rubber_code: lineupItems.rubberCode,
				player1_name: player1.name,
				player2_name: player2.name
			})
			.from(lineupSubmissions)
			.innerJoin(lineupItems, eq(lineupItems.submissionId, lineupSubmissions.id))
			.leftJoin(player1, eq(player1.id, lineupItems.player1Id))
			.leftJoin(player2, eq(player2.id, lineupItems.player2Id))
			.orderBy(
				asc(lineupSubmissions.tieId),
				asc(lineupSubmissions.side),
				asc(lineupItems.rubberCode)
			),
		// 進行中試合の全イベント(紙スコアシートに審判画面と同じ点数推移グリッドを描くため)
		db
			.select({
				match_id: scoreEvents.matchId,
				seq_no: scoreEvents.seqNo,
				event_type: scoreEvents.eventType,
				side: scoreEvents.side,
				game_no: scoreEvents.gameNo,
				score_a_after: scoreEvents.scoreAAfter,
				score_b_after: scoreEvents.scoreBAfter,
				server_player_id_before: scoreEvents.serverPlayerIdBefore,
				server_player_id_after: scoreEvents.serverPlayerIdAfter,
				receiver_player_id_before: scoreEvents.receiverPlayerIdBefore,
				receiver_player_id_after: scoreEvents.receiverPlayerIdAfter,
				target_seq_no: scoreEvents.targetSeqNo
			})
			.from(scoreEvents)
			.innerJoin(matches, eq(matches.id, scoreEvents.matchId))
			.where(and(inTournament, notInArray(matches.status, [...TERMINAL_MATCH_STATUSES])))
			.orderBy(asc(scoreEvents.matchId), asc(scoreEvents.seqNo)),
		recentEventsQuery(db, tournament.id),
		lastEventIdQuery(db, tournament.id)
	]);

	// 行の型(types.ts)はパケットの形。スキーマから読んだ行をそのまま入れられることを型で確かめる
	const teamsOut: TeamRow[] = teamRows;
	const tiesOut: TieRow[] = tieRows;
	const rubbersOut: RubberRow[] = rubberRows;
	const courtsOut: CourtRow[] = courtRows;
	const matchesOut: MatchRow[] = matchRows;
	const matchSidesOut: MatchSideRow[] = matchSideRows;
	const matchSidePlayersOut: MatchSidePlayerRow[] = matchSidePlayerRows;
	const matchSnapshotsOut: MatchSnapshotRow[] = matchSnapshotRows;
	const lineupsOut: LineupRow[] = lineupRows;
	const scoreEventsOut: ScoresheetEventRow[] = scoresheetEventRows;
	const recentEventsOut: EventRow[] = recentEventRows;

	return {
		generatedAt: new Date().toISOString(),
		tournamentId: tournament.id,
		tournamentName: tournament.name,
		lastEventId: Number(lastEventRows[0]?.id ?? 0),
		teams: teamsOut,
		ties: tiesOut,
		rubbers: rubbersOut,
		courts: courtsOut,
		matches: matchesOut,
		matchSides: matchSidesOut,
		matchSidePlayers: matchSidePlayersOut,
		matchSnapshots: matchSnapshotsOut,
		lineups: lineupsOut,
		scoreEvents: scoreEventsOut,
		// 古い順に並べ直す
		recentEvents: recentEventsOut.slice().reverse()
	};
}
