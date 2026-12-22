import { describe, expect, it } from 'vitest';
import { isMatchActionConflictError } from './matchActionConflict';

describe('isMatchActionConflictError', () => {
	it('detects stale observedSeqNo errors, including DO/matchAction prefixes', () => {
		expect(
			isMatchActionConflictError(
				'[DO:m1/rally_won] [matchAction:m1/rally_won] Observed seqNo 4 does not match 5'
			)
		).toBe(true);
	});

	it('detects unique seqNo collisions on score_events', () => {
		expect(
			isMatchActionConflictError(
				'D1_ERROR: UNIQUE constraint failed: score_events.match_id, score_events.seq_no: SQLITE_CONSTRAINT'
			)
		).toBe(true);
	});

	it('ignores unrelated errors', () => {
		expect(isMatchActionConflictError('承認済みの試合は変更できません。')).toBe(false);
		expect(isMatchActionConflictError('UNIQUE constraint failed: ties.tie_code')).toBe(false);
		expect(isMatchActionConflictError('timed out — 処理が混み合っています')).toBe(false);
	});
});
