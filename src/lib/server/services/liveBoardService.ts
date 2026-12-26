// 公開用(観戦画面・対抗戦ページ)の種目の表示を DB から読む。
// 読んだ行から表示を組み立てる純粋な処理は publicRubberSummary にある。
import { asc, eq, inArray } from 'drizzle-orm';
import * as v from 'valibot';
import { MatchStateSchema } from '#lib/domain/schemas.ts';
import { getRequestDb } from '#lib/server/db/request.ts';
import { batchQuery } from '#lib/server/db/utils.ts';
import {
	lineupItems,
	lineupSubmissions,
	matches,
	matchSnapshots,
	rubbers,
	teamPlayers,
	teams,
	ties
} from '#lib/server/db/schema.ts';
import {
	createPublicRubberSummaries,
	type PublicGameScoreInput,
	type PublicRubberSummary
} from './publicRubberSummary';

export type { LiveGameScore, PublicRubberSummary } from './publicRubberSummary';

export async function getPublicRubbersForTie(
	tieId: string,
	revealed: boolean
): Promise<PublicRubberSummary[]> {
	const [summaries] = await getBatchedPublicRubbers([tieId], { revealed });
	return summaries ?? [];
}

// 各ゲームのスコアは matchSnapshots の MatchState(常に正)から取得する。
// スコアイベント全走査(試合あたり100行超)に比べ、試合あたり1行の読み込みで済む。
export async function fetchLiveGameScores(matchIds: string[]): Promise<PublicGameScoreInput[]> {
	if (matchIds.length === 0) return [];
	const db = getRequestDb();

	const snapshots = await batchQuery(matchIds, async (batch) =>
		db
			.select({ matchId: matchSnapshots.matchId, stateJson: matchSnapshots.stateJson })
			.from(matchSnapshots)
			.where(inArray(matchSnapshots.matchId, batch))
	);

	const results: PublicGameScoreInput[] = [];
	for (const snapshot of snapshots) {
		let state: v.InferOutput<typeof MatchStateSchema>;
		try {
			const parsed = v.safeParse(MatchStateSchema, JSON.parse(snapshot.stateJson));
			if (!parsed.success) {
				console.warn(
					'fetchLiveGameScores: match snapshot failed schema validation',
					snapshot.matchId
				);
				continue;
			}
			state = parsed.output;
		} catch (err) {
			console.warn('fetchLiveGameScores: failed to parse match snapshot', snapshot.matchId, err);
			continue;
		}
		for (const game of state.games) {
			results.push({
				matchId: snapshot.matchId,
				gameNo: game.gameNo,
				scoreA: game.score.A,
				scoreB: game.score.B
			});
		}
	}
	return results;
}

function lineupsRevealedForTie(tie: Pick<typeof ties.$inferSelect, 'lineupsRevealedAt'>): boolean {
	return !!tie.lineupsRevealedAt;
}

// tie に紐づくチーム名を解決して各行に付与する
async function attachTeamNames<T extends { teamAId: string | null; teamBId: string | null }>(
	rows: T[]
): Promise<(T & { teamAName: string | null; teamBName: string | null })[]> {
	const db = getRequestDb();
	const teamIds = [
		...new Set(rows.flatMap((t) => [t.teamAId, t.teamBId]).filter((id): id is string => !!id))
	];
	const teamRows = teamIds.length
		? await db.select().from(teams).where(inArray(teams.id, teamIds))
		: [];
	const teamNameById = new Map(teamRows.map((team) => [team.id, team.name]));
	return rows.map((row) => ({
		...row,
		teamAName: row.teamAId ? (teamNameById.get(row.teamAId) ?? null) : null,
		teamBName: row.teamBId ? (teamNameById.get(row.teamBId) ?? null) : null
	}));
}

export async function getPublicRubbers(tieId: string): Promise<PublicRubberSummary[]> {
	const db = getRequestDb();
	const tie = await db.query.ties.findFirst({ where: eq(ties.id, tieId) });
	if (!tie) return [];
	return getPublicRubbersForTie(tieId, lineupsRevealedForTie(tie));
}

export async function getBatchedPublicRubbers(
	tieIds: string[],
	options: { revealed?: boolean } = {}
): Promise<PublicRubberSummary[][]> {
	if (!tieIds.length) return [];

	const db = getRequestDb();
	const revealed = options.revealed ?? true;

	// 種目→(試合・ゲームのスコア)と、オーダー提出→中身→選手は互いに関係しないので、並べて読む
	const loadRubbersAndMatches = async () => {
		// 各 tie は必ず単一チャンクに収まるため tie 内の displayOrder 順は保たれる
		const allRubbers = await batchQuery(tieIds, (batch) =>
			db
				.select()
				.from(rubbers)
				.where(inArray(rubbers.tieId, batch))
				.orderBy(asc(rubbers.displayOrder))
		);
		const matchIds = allRubbers.map((r) => r.matchId).filter((id): id is string => !!id);
		const [allMatches, allGameScores] = await Promise.all([
			batchQuery(matchIds, (batch) =>
				db
					.select({
						id: matches.id,
						gamesWonA: matches.gamesWonA,
						gamesWonB: matches.gamesWonB,
						currentScoreA: matches.currentScoreA,
						currentScoreB: matches.currentScoreB,
						currentGameNo: matches.currentGameNo,
						status: matches.status,
						lastSeqNo: matches.lastSeqNo,
						refereeName: matches.refereeName
					})
					.from(matches)
					.where(inArray(matches.id, batch))
			),
			fetchLiveGameScores(matchIds)
		]);
		return { allRubbers, allMatches, allGameScores };
	};

	const loadLineups = async () => {
		if (!revealed) return { allSubmissions: [], allItems: [], allPlayers: [] };
		const allSubmissions = await batchQuery(tieIds, (batch) =>
			db.select().from(lineupSubmissions).where(inArray(lineupSubmissions.tieId, batch))
		);
		const allItems = await batchQuery(
			allSubmissions.map((s) => s.id),
			(batch) => db.select().from(lineupItems).where(inArray(lineupItems.submissionId, batch))
		);
		const playerIds = allItems
			.flatMap((item) => [item.player1Id, item.player2Id])
			.filter((id): id is string => !!id);
		const allPlayers = await batchQuery(playerIds, (batch) =>
			db.select().from(teamPlayers).where(inArray(teamPlayers.id, batch))
		);
		return { allSubmissions, allItems, allPlayers };
	};

	const [{ allRubbers, allMatches, allGameScores }, { allSubmissions, allItems, allPlayers }] =
		await Promise.all([loadRubbersAndMatches(), loadLineups()]);

	// Group per tie
	const rubbersByTieId = Map.groupBy(allRubbers, (rubber) => rubber.tieId);
	const submissionsByTieId = Map.groupBy(allSubmissions, (submission) => submission.tieId);
	return tieIds.map((tieId) => {
		return createPublicRubberSummaries({
			rubbers: rubbersByTieId.get(tieId) ?? [],
			matches: allMatches,
			gameScores: allGameScores,
			revealed,
			submissions: submissionsByTieId.get(tieId) ?? [],
			items: allItems,
			players: allPlayers
		});
	});
}

export async function getTiePageData(tieId: string) {
	const db = getRequestDb();
	const tie = await db.query.ties.findFirst({ where: eq(ties.id, tieId) });
	if (!tie) return null;

	const revealed = lineupsRevealedForTie(tie);

	const [[tieWithTeamNames], rubberData] = await Promise.all([
		attachTeamNames([tie]),
		getPublicRubbersForTie(tieId, revealed)
	]);

	return {
		tie: {
			id: tie.id,
			phase: tie.phase,
			tieCode: tie.tieCode,
			status: tie.status,
			teamAId: tie.teamAId,
			teamBId: tie.teamBId,
			teamAName: tieWithTeamNames.teamAName,
			teamBName: tieWithTeamNames.teamBName,
			teamScoreA: tie.teamScoreA,
			teamScoreB: tie.teamScoreB,
			venue: tie.venue,
			courtBlockCode: tie.courtBlockCode,
			scheduledStartAt: tie.scheduledStartAt
		},
		rubbers: rubberData.map((r) => ({
			id: r.id,
			code: r.code,
			matchId: r.matchId,
			status: r.status,
			matchStatus: r.matchStatus,
			lastSeqNo: r.lastSeqNo,
			winnerSide: r.winnerSide,
			sideAPlayers: r.sideAPlayers,
			sideBPlayers: r.sideBPlayers,
			gamesScore: r.gamesScore,
			pointScore: r.pointScore,
			gameDetails: r.gameDetails.map((g) => ({
				gameNo: g.gameNo,
				scoreA: g.scoreA,
				scoreB: g.scoreB,
				winnerSide: g.winnerSide
			}))
		}))
	};
}
export type TiePageData = NonNullable<Awaited<ReturnType<typeof getTiePageData>>>;
