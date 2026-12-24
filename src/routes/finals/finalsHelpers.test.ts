import { describe, expect, test } from 'vitest';
import {
	canGenerateFifthPlace,
	canGenerateSemifinals,
	getFifthPlaceHint,
	getSemifinalsHint,
	canGenerateFinals,
	getFinalsHint,
	isSuggestionMismatch,
	seedSelection,
	standingLabel,
	suggestedTeamId,
	teamSelectItems
} from './finalsHelpers';

const allReady = {
	x1TeamAId: 'a1',
	x1TeamBId: 'b2',
	x2TeamAId: 'a2',
	x2TeamBId: 'b1'
};

// ─── canGenerateSemifinals ────────────────────────────────────────────────────

describe('canGenerateSemifinals', () => {
	test('returns true when all semifinal teams are selected', () => {
		expect(canGenerateSemifinals(allReady)).toBe(true);
	});

	test('returns false when a semifinal slot is empty', () => {
		expect(canGenerateSemifinals({ ...allReady, x1TeamAId: '' })).toBe(false);
	});

	test('returns false when a team is duplicated', () => {
		expect(canGenerateSemifinals({ ...allReady, x2TeamAId: 'a1' })).toBe(false);
	});
});

// ─── getSemifinalsHint ────────────────────────────────────────────────────────

describe('getSemifinalsHint', () => {
	test('returns null when generation is possible', () => {
		expect(getSemifinalsHint(allReady)).toBeNull();
	});

	test('mentions missing semifinal selections', () => {
		const hint = getSemifinalsHint({ ...allReady, x1TeamBId: '' });
		expect(hint).toContain('準決勝の全チーム');
	});

	test('mentions duplicated selections', () => {
		const hint = getSemifinalsHint({ ...allReady, x2TeamBId: 'a1' });
		expect(hint).toContain('同じチーム');
	});
});

describe('canGenerateFifthPlace', () => {
	test('returns true when both teams are selected', () => {
		expect(canGenerateFifthPlace({ x3TeamAId: 'a3', x3TeamBId: 'b3' })).toBe(true);
	});

	test('returns false when a slot is empty', () => {
		expect(canGenerateFifthPlace({ x3TeamAId: 'a3', x3TeamBId: '' })).toBe(false);
	});

	test('returns false when the same team is selected twice', () => {
		expect(canGenerateFifthPlace({ x3TeamAId: 'a3', x3TeamBId: 'a3' })).toBe(false);
	});
});

describe('getFifthPlaceHint', () => {
	test('returns null when generation is possible', () => {
		expect(getFifthPlaceHint({ x3TeamAId: 'a3', x3TeamBId: 'b3' })).toBeNull();
	});

	test('mentions missing fifth-place selections', () => {
		expect(getFifthPlaceHint({ x3TeamAId: '', x3TeamBId: 'b3' })).toContain('5位決定戦');
	});

	test('mentions duplicated fifth-place selections', () => {
		expect(getFifthPlaceHint({ x3TeamAId: 'a3', x3TeamBId: 'a3' })).toContain('同じチーム');
	});
});

// ─── canGenerateFinals ────────────────────────────────────────────────────────

describe('canGenerateFinals', () => {
	const finishedSemi = { tieCode: 'X-1', status: 'finished' };
	const confirmedSemi = { tieCode: 'X-2', status: 'confirmed' };
	const playingSemi = { tieCode: 'X-1', status: 'playing' };

	test('returns true when both semis are finished', () => {
		expect(canGenerateFinals(finishedSemi, { tieCode: 'X-2', status: 'finished' })).toBe(true);
	});

	test('returns true when both semis are confirmed', () => {
		expect(canGenerateFinals(confirmedSemi, { tieCode: 'X-1', status: 'confirmed' })).toBe(true);
	});

	test('returns true when one semi is finished and the other confirmed', () => {
		expect(canGenerateFinals(finishedSemi, confirmedSemi)).toBe(true);
	});

	test('returns false when semi 1 is still playing', () => {
		expect(canGenerateFinals(playingSemi, confirmedSemi)).toBe(false);
	});

	test('returns false when semi 1 is null', () => {
		expect(canGenerateFinals(null, confirmedSemi)).toBe(false);
	});

	test('returns false when semi 2 is null', () => {
		expect(canGenerateFinals(finishedSemi, null)).toBe(false);
	});

	test('returns false when both semis are null', () => {
		expect(canGenerateFinals(null, null)).toBe(false);
	});

	test('returns false when semi 2 is undefined', () => {
		expect(canGenerateFinals(finishedSemi, undefined)).toBe(false);
	});
});

// ─── getFinalsHint ────────────────────────────────────────────────────────────

describe('getFinalsHint', () => {
	const finished = { tieCode: 'X-1', status: 'finished' };
	const confirmed = { tieCode: 'X-2', status: 'confirmed' };
	const playing = { tieCode: 'X-1', status: 'playing' };

	test('returns null when both semis are finished', () => {
		expect(getFinalsHint(finished, confirmed)).toBeNull();
	});

	test('mentions generation when either semi is missing', () => {
		const hint = getFinalsHint(null, finished);
		expect(hint).toContain('準決勝');
		expect(hint).toContain('生成');
	});

	test('mentions missing semi when one is undefined', () => {
		const hint = getFinalsHint(finished, undefined);
		expect(hint).toContain('準決勝');
	});

	test('mentions result confirmation when semis exist but are not done', () => {
		const hint = getFinalsHint(playing, finished);
		expect(hint).toContain('結果確定後');
	});

	test('returns null when both semis are confirmed', () => {
		expect(getFinalsHint(confirmed, { tieCode: 'X-2', status: 'confirmed' })).toBeNull();
	});
});

// ─── チーム選択 ────────────────────────────────────────────────────────────────

const suggestions = [
	{ tieCode: 'X-1', teamAId: 'a1', teamBId: 'b2' },
	{ tieCode: 'X-2', teamAId: 'a2', teamBId: 'b1' },
	{ tieCode: 'X-3', teamAId: 'a3', teamBId: null }
];

describe('suggestedTeamId', () => {
	test('returns the suggested team for the side', () => {
		expect(suggestedTeamId(suggestions, 'X-1', 'B')).toBe('b2');
	});

	test('returns an empty string when there is no suggestion', () => {
		expect(suggestedTeamId(suggestions, 'X-3', 'B')).toBe('');
		expect(suggestedTeamId(suggestions, 'X-9', 'A')).toBe('');
	});
});

describe('seedSelection', () => {
	test('prefers teams of existing ties and falls back to suggestions', () => {
		const ties = [{ tieCode: 'X-1', teamAId: 'a3', teamBId: null }];
		expect(seedSelection(ties, suggestions)).toEqual({
			x1TeamAId: 'a3',
			x1TeamBId: 'b2',
			x2TeamAId: 'a2',
			x2TeamBId: 'b1',
			x3TeamAId: 'a3',
			x3TeamBId: ''
		});
	});
});

describe('isSuggestionMismatch', () => {
	test('is true only when a different team than the suggestion is selected', () => {
		expect(isSuggestionMismatch(suggestions, 'X-1', 'A', 'a2')).toBe(true);
		expect(isSuggestionMismatch(suggestions, 'X-1', 'A', 'a1')).toBe(false);
		expect(isSuggestionMismatch(suggestions, 'X-1', 'A', '')).toBe(false);
		expect(isSuggestionMismatch(suggestions, 'X-3', 'B', 'b3')).toBe(false);
	});
});

describe('standingLabel', () => {
	const standings = [
		{ teamId: 'a1', rank: 1, requiresTiebreaker: false },
		{ teamId: 'a2', rank: 2, requiresTiebreaker: true },
		{ teamId: 'a3', rank: null }
	];

	test('marks ranks that need a tiebreaker as provisional', () => {
		expect(standingLabel(standings, 'a1')).toBe('1位');
		expect(standingLabel(standings, 'a2')).toBe('暫定2位');
	});

	test('returns null without a rank', () => {
		expect(standingLabel(standings, 'a3')).toBeNull();
		expect(standingLabel(standings, 'zz')).toBeNull();
	});
});

describe('teamSelectItems', () => {
	test('lists the group by rank with rank labels', () => {
		const teams = [
			{ id: 'a2', name: 'Team A2', shortName: 'A2', groupCode: 'A' as const },
			{ id: 'b1', name: 'Team B1', shortName: null, groupCode: 'B' as const },
			{ id: 'a1', name: 'Team A1', shortName: null, groupCode: 'A' as const },
			{ id: 'a9', name: 'Team A9', shortName: null, groupCode: 'A' as const }
		];
		const standingA = [
			{ teamId: 'a1', rank: 1 },
			{ teamId: 'a2', rank: 2, requiresTiebreaker: true }
		];
		expect(teamSelectItems(teams, 'A', standingA, standingA)).toEqual([
			{ value: 'a1', label: 'Team A1（A 1位）' },
			{ value: 'a2', label: 'A2（A 暫定2位）' },
			{ value: 'a9', label: 'Team A9' }
		]);
	});
});
