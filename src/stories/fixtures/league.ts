/**
 * Storybook の見本に使うリーグのデータ(架空のチーム)。
 * Aリーグ 4 チームの総当たりの途中: 4 対戦が終わり、1 対戦が進行中、1 対戦が予定。
 */
import type { GroupStanding } from '#lib/server/services/standingService.ts';
import type { EntityOption, RubberRow } from '#lib/types/entities.ts';
import type { StandingsTieRecord } from '#lib/utils/standings.ts';

export const groupTeams: EntityOption[] = [
	{ id: 't1', name: '赤門クラブ' },
	{ id: 't2', name: '本郷シャトルズ' },
	{ id: 't3', name: '駒場BC' },
	{ id: 't4', name: '弥生ウィングス' }
];

function tie(
	id: string,
	teamAId: string,
	teamBId: string,
	teamScoreA: number,
	teamScoreB: number,
	status: string
): StandingsTieRecord {
	const done = status === 'confirmed';
	return {
		id,
		tieCode: id.toUpperCase(),
		teamAId,
		teamBId,
		teamScoreA,
		teamScoreB,
		status,
		winnerTeamId: done ? (teamScoreA > teamScoreB ? teamAId : teamBId) : null
	};
}

export const groupTies: StandingsTieRecord[] = [
	tie('a-1', 't1', 't2', 3, 2, 'confirmed'),
	tie('a-2', 't3', 't4', 1, 3, 'confirmed'),
	tie('a-3', 't1', 't3', 3, 0, 'confirmed'),
	tie('a-4', 't2', 't4', 3, 1, 'confirmed'),
	tie('a-5', 't1', 't4', 1, 1, 'playing'),
	tie('a-6', 't2', 't3', 0, 0, 'lineup_pending')
];

function standing(
	teamId: string,
	rank: number,
	won: number,
	lost: number,
	rubbers: [number, number],
	games: [number, number],
	requiresTiebreaker = false
): GroupStanding {
	return {
		teamId,
		teamName: groupTeams.find((t) => t.id === teamId)!.name,
		rank,
		teamMatchesWon: won,
		teamMatchesLost: lost,
		rubbersWon: rubbers[0],
		rubbersLost: rubbers[1],
		gamesWon: games[0],
		gamesLost: games[1],
		requiresTiebreaker
	};
}

export const groupStandings: GroupStanding[] = [
	standing('t1', 1, 2, 0, [6, 2], [13, 6]),
	standing('t2', 2, 1, 1, [5, 4], [11, 9]),
	standing('t4', 3, 1, 1, [4, 4], [9, 9]),
	standing('t3', 4, 0, 2, [1, 6], [3, 12])
];

/** 同率で、運営が順位を決める必要があるとき */
export const tiedStandings: GroupStanding[] = [
	standing('t1', 1, 2, 1, [8, 7], [17, 15]),
	standing('t2', 2, 2, 1, [8, 7], [17, 16], true),
	standing('t4', 2, 2, 1, [8, 7], [17, 16], true),
	standing('t3', 4, 0, 3, [6, 9], [13, 17])
];

/** 進行中の対戦の 5 種目: 2 つ終わり、1 つ試合中、2 つ未開始 */
export const tieRubbers: RubberRow[] = [
	{
		id: 'r-wd1',
		code: 'WD1',
		status: 'confirmed',
		matchStatus: 'confirmed',
		refereeName: '田中',
		winnerSide: 'A',
		playersA: ['伊藤 美咲', '渡辺 彩'],
		playersB: ['中村 結衣', '小林 葵'],
		loserLabel: null,
		gamesScore: '2-0',
		gameDetails: [
			{ gameNo: 1, scoreA: 15, scoreB: 10, winnerSide: 'A' },
			{ gameNo: 2, scoreA: 15, scoreB: 12, winnerSide: 'A' }
		],
		matchId: 'm1'
	},
	{
		id: 'r-xd1',
		code: 'XD1',
		status: 'confirmed',
		matchStatus: 'confirmed',
		refereeName: '加藤',
		winnerSide: 'B',
		playersA: ['山本 大輔', '松本 優'],
		playersB: ['井上 蓮', '木村 楓'],
		loserLabel: null,
		gamesScore: '1-2',
		gameDetails: [
			{ gameNo: 1, scoreA: 15, scoreB: 13, winnerSide: 'A' },
			{ gameNo: 2, scoreA: 11, scoreB: 15, winnerSide: 'B' },
			{ gameNo: 3, scoreA: 14, scoreB: 16, winnerSide: 'B' }
		],
		matchId: 'm2'
	},
	{
		id: 'r-md3',
		code: 'MD3',
		status: 'playing',
		matchStatus: 'playing',
		refereeName: '吉田',
		winnerSide: null,
		playersA: ['山田 太郎', '佐藤 健'],
		playersB: ['鈴木 一郎', '高橋 翔'],
		loserLabel: null,
		gamesScore: '0-0',
		gameDetails: [{ gameNo: 1, scoreA: 9, scoreB: 6 }],
		matchId: 'm3'
	},
	{
		id: 'r-md2',
		code: 'MD2',
		status: 'ready',
		matchStatus: 'scheduled',
		winnerSide: null,
		playersA: ['林 拓海', '清水 陸'],
		playersB: ['山口 颯', '森 悠斗'],
		loserLabel: null,
		gamesScore: null,
		gameDetails: [],
		matchId: 'm4'
	},
	{
		id: 'r-md1',
		code: 'MD1',
		status: 'not_ready',
		matchStatus: null,
		winnerSide: null,
		playersA: [],
		playersB: [],
		loserLabel: null,
		gamesScore: null,
		gameDetails: []
	}
];
