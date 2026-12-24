import { describe, expect, it } from 'vitest';
import { createInitialMatchState } from '#lib/domain/scoring.ts';
import type { MatchDiscipline, MatchPlayer, MatchState } from '#lib/domain/types.ts';
import {
	validateInitialServiceSelection,
	validateNextGameServiceSelection
} from './serviceSelection';

const doubles: MatchPlayer[] = [
	{ id: 'a1', side: 'A', order: 1, name: 'A1' },
	{ id: 'a2', side: 'A', order: 2, name: 'A2' },
	{ id: 'b1', side: 'B', order: 1, name: 'B1' },
	{ id: 'b2', side: 'B', order: 2, name: 'B2' }
];
const sides = { A: '東大', B: '京大' };

function stateFor(discipline: MatchDiscipline): MatchState {
	return createInitialMatchState({
		matchId: 'm1',
		tournamentId: 't1',
		courtId: null,
		discipline,
		now: '2026-12-24T00:00:00.000Z'
	});
}

/** 第1ゲームを winnerSide が取り、第2ゲームを始めるところ */
function secondGameState(winnerSide: 'A' | 'B'): MatchState {
	const state = stateFor('MD');
	return {
		...state,
		currentGameNo: 2,
		games: [
			{
				gameNo: 1,
				score: winnerSide === 'A' ? { A: 21, B: 15 } : { A: 15, B: 21 },
				winnerSide,
				midGameIntervalTaken: true,
				changeEndsRequired: false,
				changeEndsCompleted: false
			}
		]
	};
}

describe('validateInitialServiceSelection', () => {
	it('accepts a server and a receiver from different sides', () => {
		expect(() =>
			validateInitialServiceSelection(stateFor('MD'), doubles, 'a1', 'b2')
		).not.toThrow();
	});

	it('refuses a server and a receiver from the same side', () => {
		expect(() => validateInitialServiceSelection(stateFor('MD'), doubles, 'a1', 'a2')).toThrow(
			'サーバーとレシーバーが同じチームになっています'
		);
	});

	it('refuses a player who is not in the match', () => {
		expect(() => validateInitialServiceSelection(stateFor('MD'), doubles, 'x', 'b1')).toThrow(
			'選手が見つかりません'
		);
	});

	it('needs two players a side in doubles and one in singles', () => {
		const singles = [doubles[0], doubles[2]];
		expect(() => validateInitialServiceSelection(stateFor('MD'), singles, 'a1', 'b1')).toThrow(
			'ダブルスは各サイド2名が必要です'
		);
		expect(() => validateInitialServiceSelection(stateFor('MS'), doubles, 'a1', 'b1')).toThrow(
			'シングルスは各サイド1名が必要です'
		);
		expect(() =>
			validateInitialServiceSelection(stateFor('MS'), singles, 'a1', 'b1')
		).not.toThrow();
	});
});

describe('validateNextGameServiceSelection', () => {
	it('does not check the first game', () => {
		expect(() =>
			validateNextGameServiceSelection(stateFor('MD'), doubles, 'b1', 'a1', sides)
		).not.toThrow();
	});

	it('lets the winner of the previous game serve', () => {
		expect(() =>
			validateNextGameServiceSelection(secondGameState('A'), doubles, 'a2', 'b1', sides)
		).not.toThrow();
	});

	it('names the teams when the loser of the previous game is chosen to serve', () => {
		expect(() =>
			validateNextGameServiceSelection(secondGameState('A'), doubles, 'b1', 'a1', sides)
		).toThrow('前のゲームは「東大」が勝ちました。サーバーは「東大」の選手を選んでください');
	});

	it('refuses a receiver from the serving side', () => {
		expect(() =>
			validateNextGameServiceSelection(secondGameState('B'), doubles, 'b1', 'b2', sides)
		).toThrow('レシーバーは「東大」の選手を選んでください');
	});
});
