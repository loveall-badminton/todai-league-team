import { beforeEach, describe, expect, test, vi } from 'vitest';

const mockGetTieWithRubbers = vi.hoisted(() => vi.fn());
const mockListTeams = vi.hoisted(() => vi.fn());
const mockGetOfficiatingAssignment = vi.hoisted(() => vi.fn());
const mockListPlayersByIds = vi.hoisted(() => vi.fn());
const mockLoadTieLineupRows = vi.hoisted(() => vi.fn());
const mockFetchLiveGameScores = vi.hoisted(() => vi.fn());

vi.mock('#lib/server/repositories/tokyoLeagueRepository.ts', () => ({
	getOfficiatingAssignment: mockGetOfficiatingAssignment,
	getTieWithRubbers: mockGetTieWithRubbers,
	listPlayersByIds: mockListPlayersByIds,
	listTeams: mockListTeams
}));

vi.mock('#lib/server/services/lineupService.ts', async () => {
	const { groupLineupRows } = await vi.importActual<
		typeof import('#lib/server/services/lineupService.ts')
	>('#lib/server/services/lineupService.ts');
	return { groupLineupRows, loadTieLineupRows: mockLoadTieLineupRows };
});

vi.mock('#lib/server/services/liveBoardService.ts', () => ({
	fetchLiveGameScores: mockFetchLiveGameScores
}));

import { getTieAdminPageData } from './tiePageData';

const rubber = (code: string, matchId: string | null) => ({
	id: `rubber-${code}`,
	tieId: 'tie-1',
	code,
	matchId,
	status: matchId ? 'playing' : 'not_ready',
	winnerSide: null
});

function setUp(options: { revealed: boolean }) {
	mockGetTieWithRubbers.mockResolvedValue({
		tie: {
			id: 'tie-1',
			tieCode: 'A-1',
			teamAId: 'team-a',
			teamBId: 'team-b',
			lineupsRevealedAt: options.revealed ? '2026-12-26T01:00:00.000Z' : null
		},
		rubbers: [rubber('WD1', 'match-1'), rubber('XD1', null)],
		matches: [
			{
				id: 'match-1',
				gamesWonA: 0,
				gamesWonB: 0,
				currentScoreA: 5,
				currentScoreB: 3,
				currentGameNo: 1,
				status: 'playing',
				lastSeqNo: 8,
				refereeName: null
			}
		]
	});
	mockListTeams.mockResolvedValue([
		{ id: 'team-a', name: 'Alpha' },
		{ id: 'team-b', name: 'Beta' },
		{ id: 'team-c', name: 'Gamma' }
	]);
	mockGetOfficiatingAssignment.mockResolvedValue({
		assignedTeamId: 'team-c',
		assignedTeamIds: ['team-c'],
		note: 'main court'
	});
	mockLoadTieLineupRows.mockResolvedValue({
		submissions: [
			{ id: 'sub-a', tieId: 'tie-1', side: 'A' },
			{ id: 'sub-b', tieId: 'tie-1', side: 'B' }
		],
		items: [
			{ submissionId: 'sub-a', rubberCode: 'WD1', player1Id: 'p1', player2Id: 'p2' },
			{ submissionId: 'sub-a', rubberCode: 'XD1', player1Id: 'p2', player2Id: 'p3' },
			{ submissionId: 'sub-b', rubberCode: 'WD1', player1Id: 'p4', player2Id: null }
		]
	});
	mockListPlayersByIds.mockResolvedValue([
		{ id: 'p1', name: '佐藤' },
		{ id: 'p2', name: '鈴木' },
		{ id: 'p3', name: '高橋' },
		{ id: 'p4', name: '田中' }
	]);
	mockFetchLiveGameScores.mockResolvedValue([
		{ matchId: 'match-1', gameNo: 1, scoreA: 5, scoreB: 3 }
	]);
}

describe('getTieAdminPageData', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	test('builds the header from the tie, the team list and the officiating team', async () => {
		setUp({ revealed: false });

		const { header } = await getTieAdminPageData('tie-1');

		expect(header.tie).toMatchObject({
			id: 'tie-1',
			officiatingTeamId: 'team-c',
			officiatingTeamIds: ['team-c'],
			officiatingNote: 'main court'
		});
		expect(header.teamA).toEqual({ id: 'team-a', name: 'Alpha' });
		expect(header.teamB).toEqual({ id: 'team-b', name: 'Beta' });
		expect(header.rubbers).toHaveLength(2);
	});

	test('groups the lineups and reads every player once', async () => {
		setUp({ revealed: false });

		const { lineups } = await getTieAdminPageData('tie-1');

		expect(mockListPlayersByIds).toHaveBeenCalledTimes(1);
		expect(mockListPlayersByIds).toHaveBeenCalledWith(['p1', 'p2', 'p3', 'p4']);
		expect(lineups.tie).toEqual({ id: 'tie-1' });
		expect(lineups.lineups.map((l) => [l.submission.id, l.items])).toEqual([
			[
				'sub-a',
				[
					{ rubberCode: 'WD1', player1Id: 'p1', player2Id: 'p2' },
					{ rubberCode: 'XD1', player1Id: 'p2', player2Id: 'p3' }
				]
			],
			['sub-b', [{ rubberCode: 'WD1', player1Id: 'p4', player2Id: null }]]
		]);
		expect(lineups.players).toHaveLength(4);
	});

	test('shows scores in the rubbers, and players only once the lineups are revealed', async () => {
		setUp({ revealed: false });
		const before = await getTieAdminPageData('tie-1');
		expect(mockFetchLiveGameScores).toHaveBeenCalledWith(['match-1']);
		expect(before.liveRubbers[0]).toMatchObject({
			code: 'WD1',
			pointScore: '5-3',
			sideAPlayers: null,
			sideBPlayers: null
		});

		setUp({ revealed: true });
		const after = await getTieAdminPageData('tie-1');
		expect(after.liveRubbers[0]).toMatchObject({
			sideAPlayers: '佐藤 / 鈴木',
			sideBPlayers: '田中'
		});
		expect(after.liveRubbers[1]).toMatchObject({ code: 'XD1', pointScore: null });
	});

	test('answers 404 when the tie does not exist', async () => {
		setUp({ revealed: false });
		mockGetTieWithRubbers.mockResolvedValue(null);

		await expect(getTieAdminPageData('missing')).rejects.toMatchObject({ status: 404 });
	});
});
