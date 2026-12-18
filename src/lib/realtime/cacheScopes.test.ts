import { describe, expect, it } from 'vitest';
import { matchScope, matchScopesForRubbers } from './cacheScopes';

describe('matchScopesForRubbers', () => {
	it('lists a scope for every rubber match', () => {
		expect(matchScopesForRubbers([{ matchId: 'm1' }, { matchId: 'm2' }])).toEqual([
			matchScope('m1'),
			matchScope('m2')
		]);
	});

	it('depends on every match (null) when a rubber has no match yet', () => {
		expect(matchScopesForRubbers([{ matchId: 'm1' }, { matchId: null }])).toBeNull();
	});

	it('depends on every match (null) when there are no rubbers', () => {
		expect(matchScopesForRubbers([])).toBeNull();
	});
});
