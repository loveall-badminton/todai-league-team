// 公開用の種目の表示(ゲームごとのスコア、選手名、表示上の状態)を、DB から読んだ行で組み立てる。
// DB には触らない。読み込みは liveBoardService にある。
import {
	isActiveMatchStatus,
	isResultMatchStatus,
	rubberStatusForMatchStatus
} from '#lib/domain/matchStatus.ts';
import type {
	lineupItems,
	lineupSubmissions,
	matches,
	rubbers,
	teamPlayers
} from '#lib/server/db/schema.ts';

export type LiveGameScore = {
	gameNo: number;
	scoreA: number;
	scoreB: number;
	winnerSide: 'A' | 'B' | null;
};

export type PublicRubberSummary = typeof rubbers.$inferSelect & {
	winnerSide: 'A' | 'B' | null;
	matchStatus: typeof matches.$inferSelect.status | null;
	lastSeqNo: number | null;
	gamesScore: string | null; // games won: "1-0"
	pointScore: string | null; // current game points: "4-3"
	gameDetails: LiveGameScore[]; // per-game: [{gameNo:1,scoreA:21,scoreB:15}, ...]
	sideAPlayers: string | null;
	sideBPlayers: string | null;
	refereeName: string | null;
};

type PublicRubberInput = Pick<
	typeof rubbers.$inferSelect,
	'id' | 'code' | 'matchId' | 'status' | 'winnerSide'
>;
type PublicMatchInput = Pick<
	typeof matches.$inferSelect,
	| 'id'
	| 'gamesWonA'
	| 'gamesWonB'
	| 'currentScoreA'
	| 'currentScoreB'
	| 'currentGameNo'
	| 'status'
	| 'lastSeqNo'
	| 'refereeName'
>;
export type PublicGameScoreInput = {
	matchId: string;
	gameNo: number;
	scoreA: number;
	scoreB: number;
};
type PublicLineupSubmissionInput = Pick<typeof lineupSubmissions.$inferSelect, 'id' | 'side'>;
type PublicLineupItemInput = Pick<
	typeof lineupItems.$inferSelect,
	'submissionId' | 'rubberCode' | 'player1Id' | 'player2Id'
>;
type PublicTeamPlayerInput = Pick<typeof teamPlayers.$inferSelect, 'id' | 'name'>;

export function createPublicRubberSummaries<TRubber extends PublicRubberInput>(params: {
	rubbers: TRubber[];
	matches: PublicMatchInput[];
	gameScores?: PublicGameScoreInput[];
	revealed: boolean;
	submissions: PublicLineupSubmissionInput[];
	items: PublicLineupItemInput[];
	players: PublicTeamPlayerInput[];
}) {
	const sideA = params.submissions.find((s) => s.side === 'A');
	const sideB = params.submissions.find((s) => s.side === 'B');
	const gameScores = params.gameScores ?? [];
	const matchById = new Map(params.matches.map((match) => [match.id, match]));
	const gameScoresByMatchId = groupBy(gameScores, (score) => score.matchId);
	const playerNameById = new Map(params.players.map((player) => [player.id, player.name]));
	const lineupItemBySubmissionAndRubber = new Map(
		params.items.map((item) => [`${item.submissionId}:${item.rubberCode}`, item])
	);

	return params.rubbers.map((rubber) => {
		const match = rubber.matchId ? (matchById.get(rubber.matchId) ?? null) : null;
		const scores = scoreFor(match, match ? (gameScoresByMatchId.get(match.id) ?? []) : []);
		return {
			...rubber,
			winnerSide: rubber.winnerSide ?? null,
			matchStatus: match?.status ?? null,
			lastSeqNo: match?.lastSeqNo ?? null,
			refereeName: match?.refereeName ?? null,
			status: rubberStatusForMatch(rubber.status, match),
			gamesScore: scores.gamesScore,
			pointScore: scores.pointScore,
			gameDetails: scores.gameDetails,
			sideAPlayers: params.revealed
				? lineupNames(
						lineupItemBySubmissionAndRubber,
						playerNameById,
						sideA?.id ?? null,
						rubber.code
					)
				: null,
			sideBPlayers: params.revealed
				? lineupNames(
						lineupItemBySubmissionAndRubber,
						playerNameById,
						sideB?.id ?? null,
						rubber.code
					)
				: null
		};
	});
}

function rubberStatusForMatch(
	currentStatus: PublicRubberInput['status'],
	match: PublicMatchInput | null
): PublicRubberInput['status'] {
	if (!match) return currentStatus;
	return rubberStatusForMatchStatus(match.status) ?? currentStatus;
}

function winnerSide(scoreA: number, scoreB: number): 'A' | 'B' | null {
	if (scoreA > scoreB) return 'A';
	if (scoreB > scoreA) return 'B';
	return null;
}

function scoreFor(
	match: PublicMatchInput | null,
	gameScores: PublicGameScoreInput[]
): { gamesScore: string | null; pointScore: string | null; gameDetails: LiveGameScore[] } {
	if (!match) return { gamesScore: null, pointScore: null, gameDetails: [] };

	const matchGames = [...gameScores].sort((a, b) => a.gameNo - b.gameNo);

	const gameDetails: LiveGameScore[] = [];

	// Completed games (before current game number)
	for (const g of matchGames) {
		if (g.gameNo < match.currentGameNo) {
			gameDetails.push({
				gameNo: g.gameNo,
				scoreA: g.scoreA,
				scoreB: g.scoreB,
				winnerSide: winnerSide(g.scoreA, g.scoreB)
			});
		}
	}

	// Current / final game
	// cancelled は打ち切り時点のスコアを matches テーブルから表示するため active 扱い
	const isActive = isActiveMatchStatus(match.status) || match.status === 'cancelled';
	const isEnded = isResultMatchStatus(match.status);

	if (isActive) {
		// Use live score from matches table (most current)
		gameDetails.push({
			gameNo: match.currentGameNo,
			scoreA: match.currentScoreA,
			scoreB: match.currentScoreB,
			winnerSide: null
		});
	} else if (isEnded) {
		// Use last event's score for the final game, fall back to matches table
		const finalLiveGameScore = matchGames.find((g) => g.gameNo === match.currentGameNo);
		const finalScoreA = finalLiveGameScore?.scoreA ?? match.currentScoreA;
		const finalScoreB = finalLiveGameScore?.scoreB ?? match.currentScoreB;
		gameDetails.push({
			gameNo: match.currentGameNo,
			scoreA: finalScoreA,
			scoreB: finalScoreB,
			winnerSide: winnerSide(finalScoreA, finalScoreB)
		});
	}

	return {
		gamesScore: `${match.gamesWonA}-${match.gamesWonB}`,
		pointScore: `${match.currentScoreA}-${match.currentScoreB}`,
		gameDetails
	};
}

function lineupNames(
	itemsBySubmissionAndRubber: Map<string, PublicLineupItemInput>,
	playerNameById: Map<string, string>,
	submissionId: string | null,
	rubberCode: string
) {
	if (!submissionId) return null;
	const item = itemsBySubmissionAndRubber.get(`${submissionId}:${rubberCode}`);
	if (!item) return null;
	const first = playerNameById.get(item.player1Id) ?? '';
	const second = playerNameById.get(item.player2Id) ?? '';
	return [first, second].filter(Boolean).join(' / ') || null;
}

export function groupBy<T, K>(items: T[], keyFor: (item: T) => K) {
	const map = new Map<K, T[]>();
	for (const item of items) {
		const key = keyFor(item);
		const group = map.get(key);
		if (group) group.push(item);
		else map.set(key, [item]);
	}
	return map;
}
