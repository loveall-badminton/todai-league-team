import { describe, expect, it } from 'vitest';
import { LINEUP_STATUSES, lineupMachine } from './lineupStatus';
import { TIE_STATUSES, calculateTieResult, tieMachine, type TieStatus } from './tieProgress';

describe('lineupMachine', () => {
	it('lets a team edit only before the organisers approve', () => {
		const editable = LINEUP_STATUSES.filter((s) => lineupMachine.can(s, 'save'));
		expect(editable).toEqual(['draft', 'submitted']);
	});

	it('approves only a submitted lineup, and unlocks only before it is revealed', () => {
		expect(lineupMachine.can('draft', 'lock')).toBe(false);
		expect(lineupMachine.next('submitted', 'lock')).toBe('locked');
		expect(lineupMachine.next('locked', 'unlock')).toBe('submitted');
		expect(lineupMachine.can('revealed', 'unlock')).toBe(false);
	});

	it('reveals only approved lineups, and undoing a start hides them again', () => {
		expect(lineupMachine.can('submitted', 'reveal')).toBe(false);
		expect(lineupMachine.next('locked', 'reveal')).toBe('revealed');
		expect(lineupMachine.next('revealed', 'unreveal')).toBe('locked');
	});
});

describe('tieMachine', () => {
	it('never leaves a confirmed tie', () => {
		expect(tieMachine.events('confirmed')).toEqual([]);
	});

	it('starts only when the lineups are in, and confirms only a finished tie', () => {
		const startable = TIE_STATUSES.filter((s) => tieMachine.can(s, 'start'));
		expect(startable).toEqual(['lineup_submitted']);
		const confirmable = TIE_STATUSES.filter((s) => tieMachine.can(s, 'confirm'));
		expect(confirmable).toEqual(['finished']);
	});

	it('does not let lineup changes move a tie that has started', () => {
		for (const status of ['playing', 'finished', 'confirmed'] as const) {
			expect(tieMachine.can(status, 'lineupsReady')).toBe(false);
			expect(tieMachine.can(status, 'lineupsPending')).toBe(false);
		}
	});

	// 種目の結果から計算し直した状態(calculateTieResult)も、表にある行き先だけになる
	it('agrees with calculateTieResult for a tie in play', () => {
		const tie = (status: TieStatus) => ({ teamAId: 'a', teamBId: 'b', status });
		const rubber = (winnerSide: 'A' | 'B' | null, status: string) => ({ winnerSide, status });
		const decided = [
			rubber('A', 'finished'),
			rubber('A', 'finished'),
			rubber('A', 'finished'),
			rubber(null, 'scheduled'),
			rubber(null, 'scheduled')
		];
		const undecided = [rubber('A', 'finished'), rubber(null, 'playing')];

		expect(calculateTieResult(tie('playing'), decided).status).toBe(
			tieMachine.next('playing', 'decide')
		);
		expect(calculateTieResult(tie('finished'), undecided).status).toBe(
			tieMachine.next('finished', 'reopen')
		);
	});
});
