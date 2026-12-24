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

interface TournamentRow {
	id: string;
	name: string;
}

export async function resolveTournament(
	db: D1Database,
	tournamentId?: string
): Promise<TournamentRow> {
	if (tournamentId) {
		const row = await db
			.prepare('SELECT id, name FROM tournaments WHERE id = ?')
			.bind(tournamentId)
			.first<TournamentRow>();
		if (row) return row;
		throw new Error(`tournament not found: ${tournamentId}`);
	}

	const row = await db
		.prepare(
			`SELECT id, name FROM tournaments
			 WHERE status IN ('running', 'published')
			 ORDER BY CASE status WHEN 'running' THEN 0 ELSE 1 END, starts_at DESC, created_at DESC
			 LIMIT 1`
		)
		.first<TournamentRow>();
	if (row) return row;

	const fallback = await db
		.prepare('SELECT id, name FROM tournaments ORDER BY created_at DESC LIMIT 1')
		.first<TournamentRow>();
	if (fallback) return fallback;
	throw new Error('no tournament found');
}

/**
 * score_events は大会でいちばん大きい表なので、全部を読まない書き方にする。
 *
 * matches と JOIN すると、大会の試合ごとに全イベントを読んでから並べ替えるので、1回で全行を
 * 読んでいた(2分ごとの定期生成で D1 の無料枠を使い切った一因)。大会の絞り込みを相関サブクエリに
 * すると、rowid の大きい方から読んで、必要な件数がそろったところで止まる。
 * backupSnapshot.cf.test.ts が読む行数を確かめている。
 */
export const RECENT_EVENTS_SQL = `SELECT se.rowid AS global_id, se.id, se.match_id, se.seq_no, se.event_type,
        se.side, se.game_no, se.score_a_after, se.score_b_after,
        se.actor_name, se.created_at
 FROM score_events se
 WHERE (SELECT m.tournament_id FROM matches m WHERE m.id = se.match_id) = ?
 ORDER BY se.rowid DESC LIMIT 500`;

/** 大会全体の通し番号の最大値(紙運用に切り替えたら、この次の番号から手書きで振る) */
export const LAST_EVENT_ID_SQL = `SELECT COALESCE(
   (SELECT se.rowid FROM score_events se
    WHERE (SELECT m.tournament_id FROM matches m WHERE m.id = se.match_id) = ?
    ORDER BY se.rowid DESC LIMIT 1),
   0) AS last_event_id`;

/**
 * 前回の生成から何か変わったかを安く見るための目印。定期の見回り(cron)が、変わっていたときだけ
 * 作り直すのに使う。score_events は rowid の最大値なので1行で済み、ほかは小さい表の更新時刻。
 */
export async function readChangeMarker(db: D1Database): Promise<string> {
	const row = await db
		.prepare(
			`SELECT (SELECT COALESCE(MAX(rowid), 0) FROM score_events)
			        || '|' || (SELECT COALESCE(MAX(updated_at), '') FROM ties)
			        || '|' || (SELECT COALESCE(MAX(updated_at), '') FROM matches)
			        || '|' || (SELECT COALESCE(MAX(updated_at), '') FROM lineup_submissions)
			        || '|' || (SELECT COUNT(*) FROM ties)
			        || '|' || (SELECT COUNT(*) || '/' || COALESCE(MAX(updated_at), '') FROM teams) AS marker`
		)
		.first<{ marker: string }>();
	return row?.marker ?? '';
}

export async function collectSnapshot(db: D1Database, tournamentId?: string): Promise<BackupState> {
	const tournament = await resolveTournament(db, tournamentId);

	const [
		teams,
		ties,
		rubbers,
		courts,
		matches,
		matchSides,
		matchSidePlayers,
		matchSnapshots,
		lineups,
		scoreEvents,
		recentEvents,
		lastEvent
	] = await db.batch([
		db.prepare(
			`SELECT id, name, short_name, group_code, status, display_order
			 FROM teams ORDER BY display_order, name`
		),
		db.prepare(
			`SELECT t.id, t.tie_code, t.phase, t.group_code, t.round_label, t.status,
			        t.team_score_a, t.team_score_b, t.winner_team_id, t.display_order,
			        t.scheduled_start_at, t.venue, t.court_block_code, t.operation_note,
			        t.team_a_id, t.team_b_id,
			        ta.name AS team_a_name, tb.name AS team_b_name
			 FROM ties t
			 LEFT JOIN teams ta ON ta.id = t.team_a_id
			 LEFT JOIN teams tb ON tb.id = t.team_b_id
			 ORDER BY t.display_order, t.tie_code`
		),
		db.prepare(
			`SELECT id, tie_id, code, discipline, display_order, match_id, status, winner_side
			 FROM rubbers ORDER BY tie_id, display_order`
		),
		db
			.prepare(
				`SELECT id, name, display_order, status FROM courts
				 WHERE tournament_id = ? ORDER BY display_order, name`
			)
			.bind(tournament.id),
		db
			.prepare(
				`SELECT m.id, m.court_id, c.name AS court_name, m.discipline, m.status,
				        m.current_game_no, m.current_score_a, m.current_score_b,
				        m.games_won_a, m.games_won_b, m.winner_side, m.current_serving_side,
				        m.last_seq_no, m.rubber_id, m.match_no, m.display_order,
				        m.event_name, m.round_name,
				        m.scheduled_start_at, m.actual_start_at, m.actual_end_at
				 FROM matches m
				 LEFT JOIN courts c ON c.id = m.court_id
				 WHERE m.tournament_id = ?
				 ORDER BY m.display_order, m.id`
			)
			.bind(tournament.id),
		db
			.prepare(
				`SELECT ms.match_id, ms.side, ms.display_name
				 FROM match_sides ms JOIN matches m ON m.id = ms.match_id
				 WHERE m.tournament_id = ?`
			)
			.bind(tournament.id),
		db
			.prepare(
				`SELECT p.id, p.match_id, p.side, p.player_order, p.name, p.team_name
				 FROM match_side_players p JOIN matches m ON m.id = p.match_id
				 WHERE m.tournament_id = ?
				 ORDER BY p.match_id, p.side, p.player_order`
			)
			.bind(tournament.id),
		db
			.prepare(
				`SELECT s.match_id, s.state_json
				 FROM match_snapshots s JOIN matches m ON m.id = s.match_id
				 WHERE m.tournament_id = ?`
			)
			.bind(tournament.id),
		// オーダー(未公開の draft/submitted も含む — このパケットは本部専用)
		db.prepare(
			`SELECT ls.tie_id, ls.side, ls.status, li.rubber_code,
			        p1.name AS player1_name, p2.name AS player2_name
			 FROM lineup_submissions ls
			 JOIN lineup_items li ON li.submission_id = ls.id
			 LEFT JOIN team_players p1 ON p1.id = li.player1_id
			 LEFT JOIN team_players p2 ON p2.id = li.player2_id
			 ORDER BY ls.tie_id, ls.side, li.rubber_code`
		),
		// 進行中試合の全イベント(紙スコアシートに審判画面と同じ点数推移グリッドを描くため)
		db
			.prepare(
				`SELECT se.match_id, se.seq_no, se.event_type, se.side, se.game_no,
				        se.score_a_after, se.score_b_after,
				        se.server_player_id_before, se.server_player_id_after,
				        se.receiver_player_id_before, se.receiver_player_id_after,
				        se.target_seq_no
				 FROM score_events se JOIN matches m ON m.id = se.match_id
				 WHERE m.tournament_id = ?
				   AND m.status NOT IN ('finished', 'confirmed', 'forfeited', 'retired', 'cancelled')
				 ORDER BY se.match_id, se.seq_no`
			)
			.bind(tournament.id),
		db.prepare(RECENT_EVENTS_SQL).bind(tournament.id),
		db.prepare(LAST_EVENT_ID_SQL).bind(tournament.id)
	]);

	return {
		generatedAt: new Date().toISOString(),
		tournamentId: tournament.id,
		tournamentName: tournament.name,
		lastEventId: Number(
			(lastEvent.results?.[0] as { last_event_id?: number } | undefined)?.last_event_id ?? 0
		),
		teams: (teams.results ?? []) as unknown as TeamRow[],
		ties: (ties.results ?? []) as unknown as TieRow[],
		rubbers: (rubbers.results ?? []) as unknown as RubberRow[],
		courts: (courts.results ?? []) as unknown as CourtRow[],
		matches: (matches.results ?? []) as unknown as MatchRow[],
		matchSides: (matchSides.results ?? []) as unknown as MatchSideRow[],
		matchSidePlayers: (matchSidePlayers.results ?? []) as unknown as MatchSidePlayerRow[],
		matchSnapshots: (matchSnapshots.results ?? []) as unknown as MatchSnapshotRow[],
		lineups: (lineups.results ?? []) as unknown as LineupRow[],
		scoreEvents: (scoreEvents.results ?? []) as unknown as ScoresheetEventRow[],
		recentEvents: ((recentEvents.results ?? []) as unknown as EventRow[]).slice().reverse()
	};
}
