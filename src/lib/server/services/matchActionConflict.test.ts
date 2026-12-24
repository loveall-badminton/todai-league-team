import { describe, expect, it } from 'vitest';
import {
	isMatchActionConflictError,
	isMatchActionRetryableError,
	matchActionErrorText
} from './matchActionConflict';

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

describe('isMatchActionRetryableError', () => {
	it('detects failures where the write may or may not have happened', () => {
		expect(
			isMatchActionRetryableError(
				'[DO:m1/rally_won] timed out — 処理が混み合っています。しばらくしてから再試行してください'
			)
		).toBe(true);
		expect(isMatchActionRetryableError('Network connection lost.')).toBe(true);
		expect(isMatchActionRetryableError('D1_ERROR: SQLITE_BUSY: database is locked')).toBe(true);
	});

	it('ignores rejections that a resend would not change', () => {
		expect(isMatchActionRetryableError('承認済みの試合は変更できません。')).toBe(false);
		expect(isMatchActionRetryableError('Observed seqNo 4 does not match 5')).toBe(false);
		expect(isMatchActionRetryableError('Rally can be recorded only while playing')).toBe(false);
	});
});

describe('matchActionErrorText', () => {
	it('drops the prefixes added for the logs and keeps other messages as they are', () => {
		expect(
			matchActionErrorText(
				'[DO:m1/result_entered] [matchAction:m1/result_entered] 勝敗が決まっていません'
			)
		).toBe('勝敗が決まっていません');
		expect(matchActionErrorText('[matchAction:m1/result_entered] 勝敗が決まっていません')).toBe(
			'勝敗が決まっていません'
		);
		expect(matchActionErrorText('勝敗が決まっていません')).toBe('勝敗が決まっていません');
	});
});
