import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { MatchState } from '#lib/domain/types.ts';

const mocks = vi.hoisted(() => ({
	notifyLiveBoard: vi.fn(),
	notifyScoreChange: vi.fn(),
	notifyTie: vi.fn(),
	getTieContextForMatch: vi.fn(),
	getScheduleTieData: vi.fn(),
	requestBackup: vi.fn()
}));

vi.mock('#lib/server/backup/backupWorker.ts', () => ({ requestBackup: mocks.requestBackup }));

vi.mock('./broadcast', () => ({
	notifyLiveBoard: mocks.notifyLiveBoard,
	notifyScoreChange: mocks.notifyScoreChange,
	notifyTie: mocks.notifyTie
}));
vi.mock('#lib/server/repositories/matchRepository.ts', () => ({
	getTieContextForMatch: mocks.getTieContextForMatch
}));
vi.mock('#lib/server/services/livePageService.ts', () => ({
	getScheduleTieData: mocks.getScheduleTieData
}));

import * as liveChanges from './liveChanges';

function score(status: string) {
	return {
		state: { status } as MatchState,
		event: { type: 'winner_confirmed' as const }
	};
}

beforeEach(() => vi.clearAllMocks());

describe('scoreChanged', () => {
	test('sends only the score while the match is going on', async () => {
		await liveChanges.scoreChanged('m1', score('playing'));
		expect(mocks.notifyScoreChange).toHaveBeenCalledWith('m1', ['score'], {
			score: score('playing')
		});
		expect(mocks.notifyTie).not.toHaveBeenCalled();
		expect(mocks.notifyLiveBoard).not.toHaveBeenCalled();
	});

	test('when the match ends, also refreshes its tie and the standings, with the new tie row', async () => {
		mocks.getTieContextForMatch.mockResolvedValue({ tieId: 't1', phase: 'group_a' });
		mocks.getScheduleTieData.mockResolvedValue({ id: 't1' });

		await liveChanges.scoreChanged('m1', score('finished'));

		expect(mocks.notifyTie).toHaveBeenCalledWith('t1', ['schedule', 'standings'], {
			schedule: {
				tieIds: ['t1'],
				phases: ['group_a'],
				scopes: ['tie_header', 'rubbers'],
				ties: [{ id: 't1' }]
			},
			standings: { tieIds: ['t1'] }
		});
	});

	test('falls back to a board-wide refresh for a match outside any tie', async () => {
		mocks.getTieContextForMatch.mockResolvedValue(null);
		await liveChanges.scoreChanged('m1', score('finished'));
		expect(mocks.notifyLiveBoard).toHaveBeenCalledWith(['schedule', 'standings']);
	});

	test('still refreshes the tie when its row cannot be read', async () => {
		mocks.getTieContextForMatch.mockResolvedValue({ tieId: 't1', phase: 'final' });
		mocks.getScheduleTieData.mockRejectedValue(new Error('D1 down'));
		await liveChanges.scoreChanged('m1', score('finished'));
		expect(mocks.notifyTie.mock.calls[0][2].schedule).not.toHaveProperty('ties');
	});
});

describe('tie and league changes', () => {
	test('tie start and lineup changes reach the lineup pages', () => {
		liveChanges.tieStarted('t1');
		liveChanges.tieDetailsChanged('t2');
		expect(mocks.notifyTie).toHaveBeenCalledWith('t1', ['score', 'schedule'], {
			schedule: { tieIds: ['t1'], scopes: ['tie_header', 'rubbers', 'lineups'] }
		});
		expect(mocks.notifyTie).toHaveBeenCalledWith('t2', ['schedule'], {
			schedule: { tieIds: ['t2'], scopes: ['tie_header', 'lineups'] }
		});
	});

	test('a tie result also reaches the standings and the finals', () => {
		liveChanges.tieResultChanged('t1');
		expect(mocks.notifyTie).toHaveBeenCalledWith('t1', ['standings', 'schedule', 'finals'], {
			standings: { tieIds: ['t1'] },
			schedule: { tieIds: ['t1'], scopes: ['tie_header'] },
			finals: { tieIds: ['t1'] }
		});
	});

	test('a cut-off match sends its state as a cutoff event', () => {
		const state = { status: 'cancelled' } as MatchState;
		liveChanges.matchCutOff('m1', state);
		expect(mocks.notifyScoreChange).toHaveBeenCalledWith('m1', ['score'], {
			score: { state, event: { type: 'cutoff' } }
		});
	});

	test('league changes name the league or its phase', () => {
		liveChanges.tieCreated('t1', 'semifinal');
		liveChanges.tieOrderChanged(['t1', 't2'], 'B');
		liveChanges.tieOrderChanged(['t3']);
		liveChanges.groupTiesGenerated('A');
		liveChanges.standingsChanged('A');
		liveChanges.tiebreakerCreated('B');
		liveChanges.tiebreakerResultSynced('B');
		liveChanges.finalsGenerated();

		expect(mocks.notifyLiveBoard.mock.calls).toEqual([
			[['schedule'], { schedule: { tieIds: ['t1'], phases: ['semifinal'] } }],
			[['schedule'], { schedule: { tieIds: ['t1', 't2'], phases: ['group_b'] } }],
			[['schedule'], { schedule: { tieIds: ['t3'] } }],
			[
				['standings', 'schedule'],
				{ standings: { groupCodes: ['A'] }, schedule: { phases: ['group_a'] } }
			],
			[['standings'], { standings: { groupCodes: ['A'] } }],
			[
				['standings', 'schedule'],
				{ standings: { groupCodes: ['B'] }, schedule: { phases: ['ranking_tiebreaker'] } }
			],
			[['standings', 'score'], { standings: { groupCodes: ['B'] } }],
			[
				['finals', 'schedule'],
				{
					finals: { phases: ['semifinal', 'fifth_place', 'third_place', 'final'] },
					schedule: { phases: ['semifinal', 'fifth_place', 'third_place', 'final'] }
				}
			]
		]);
	});
});

// 名前や得点ルールはどの画面にも出るので、全体に取り直しを促す(トピックも範囲も絞らない)
describe('team and settings changes', () => {
	test.each([
		['teamsChanged', liveChanges.teamsChanged],
		['settingsChanged', liveChanges.settingsChanged]
	] as const)('%s asks every live page to reload', (_, change) => {
		change();
		expect(mocks.notifyLiveBoard).toHaveBeenCalledWith();
		expect(mocks.requestBackup).toHaveBeenCalled();
	});
});

describe('emergency backup', () => {
	test('is not requested for each point while the match is going on', async () => {
		await liveChanges.scoreChanged('m1', score('playing'));
		expect(mocks.requestBackup).not.toHaveBeenCalled();
	});

	test('is requested between games and when the match ends', async () => {
		mocks.getTieContextForMatch.mockResolvedValue(null);
		await liveChanges.scoreChanged('m1', score('interval'));
		await liveChanges.scoreChanged('m1', score('finished'));
		expect(mocks.requestBackup).toHaveBeenCalledTimes(2);
	});

	test('is requested when a tie, its lineups or the finals change', () => {
		liveChanges.tieDetailsChanged('t1');
		liveChanges.tieResultChanged('t1');
		liveChanges.finalsGenerated();
		expect(mocks.requestBackup).toHaveBeenCalledTimes(3);
	});
});
