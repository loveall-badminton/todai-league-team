import {
	getOfficiatingAssignment,
	getTieWithRubbers,
	listPlayersByIds,
	listTeams
} from '#lib/server/repositories/tokyoLeagueRepository.ts';
import { fetchLiveGameScores } from '#lib/server/services/liveBoardService.ts';
import { groupLineupRows, loadTieLineupRows } from '#lib/server/services/lineupService.ts';
import { createPublicRubberSummaries } from '#lib/server/services/publicRubberSummary.ts';
import { error } from '@sveltejs/kit';

/**
 * 運営の対抗戦ページの表示(見出し・オーダー・種目の表示)をまとめて読む。
 *
 * 3 つは同じ対戦・種目・試合・オーダー・選手を使うので、それぞれ別に読むと同じ表を何度も読む。
 * ここで 1 回ずつ読んで、3 つを組み立てる。
 */
export async function getTieAdminPageData(tieId: string) {
	const [tieResult, teams, officiating, lineupRows] = await Promise.all([
		getTieWithRubbers(tieId),
		listTeams(),
		getOfficiatingAssignment(tieId),
		loadTieLineupRows(tieId)
	]);
	if (!tieResult) error(404, 'Tie not found');
	const { tie, rubbers, matches } = tieResult;

	const matchIds = rubbers.map((rubber) => rubber.matchId).filter((id): id is string => !!id);
	const playerIds = [
		...new Set(
			lineupRows.items
				.flatMap((item) => [item.player1Id, item.player2Id])
				.filter((id): id is string => !!id)
		)
	];
	const [gameScores, players] = await Promise.all([
		fetchLiveGameScores(matchIds),
		listPlayersByIds(playerIds)
	]);

	const teamById = new Map(teams.map((team) => [team.id, team]));
	// 公開前のオーダーは、種目の表示(観戦画面と同じもの)には出さない
	const revealed = !!tie.lineupsRevealedAt;

	return {
		header: {
			tie: {
				...tie,
				officiatingTeamId: officiating?.assignedTeamId ?? null,
				officiatingTeamIds: officiating?.assignedTeamIds ?? [],
				officiatingNote: officiating?.note ?? null
			},
			rubbers,
			teams,
			teamA: (tie.teamAId ? teamById.get(tie.teamAId) : null) ?? null,
			teamB: (tie.teamBId ? teamById.get(tie.teamBId) : null) ?? null
		},
		lineups: {
			tie: { id: tieId },
			lineups: groupLineupRows(lineupRows),
			players
		},
		liveRubbers: createPublicRubberSummaries({
			rubbers,
			matches,
			gameScores,
			revealed,
			submissions: revealed ? lineupRows.submissions : [],
			items: revealed ? lineupRows.items : [],
			players: revealed ? players : []
		})
	};
}
