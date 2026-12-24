import { error } from '@sveltejs/kit';
import { APIError } from 'better-auth/api';
import { describe, expect, test } from 'vitest';
import { errorMessage } from './errorMessage';

function caught(fn: () => unknown): unknown {
	try {
		fn();
	} catch (err) {
		return err;
	}
	throw new Error('did not throw');
}

describe('errorMessage', () => {
	test('reads the message of a SvelteKit HttpError, which is not an Error', () => {
		const err = caught(() => error(400, '対戦が見つかりません'));
		expect(err instanceof Error).toBe(false);
		expect(errorMessage(err, '失敗')).toBe('対戦が見つかりません');
	});

	test('reads an Error, including better-auth APIError', () => {
		expect(errorMessage(new Error('壊れた'))).toBe('壊れた');
		expect(errorMessage(new APIError('BAD_REQUEST', { message: 'ID が不正です' }))).toBe(
			'ID が不正です'
		);
	});

	test('falls back when there is no message', () => {
		expect(errorMessage(new Error(''), '失敗')).toBe('失敗');
		expect(errorMessage('just a string', '失敗')).toBe('失敗');
		expect(errorMessage(null)).toBe('処理に失敗しました');
	});
});
