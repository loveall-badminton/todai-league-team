import { error } from '@sveltejs/kit';
import { APIError } from 'better-auth/api';
import { describe, expect, test, vi } from 'vitest';
import {
	errorMessage,
	isInternalDbError,
	isNetworkError,
	NETWORK_ERROR_MESSAGE
} from './errorMessage';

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

	test.each(['Failed to fetch', 'NetworkError when attempting to fetch resource.', 'Load failed'])(
		'shows a Japanese message when the network fails (%s)',
		(message) => {
			const err = new TypeError(message);
			expect(isNetworkError(err)).toBe(true);
			expect(errorMessage(err, '失敗')).toBe(NETWORK_ERROR_MESSAGE);
		}
	);

	test('keeps other TypeErrors as they are', () => {
		const err = new TypeError('x is not a function');
		expect(isNetworkError(err)).toBe(false);
		expect(errorMessage(err, '失敗')).toBe('x is not a function');
	});

	test('hides database errors, which carry SQL and parameters, and logs them', () => {
		const log = vi.spyOn(console, 'error').mockImplementation(() => {});
		const err = new Error(
			'Failed query: update "lineup_submissions" set "status" = ? params: locked,abc',
			{ cause: new Error('D1_ERROR: database is locked: SQLITE_BUSY') }
		);
		expect(isInternalDbError(err)).toBe(true);
		expect(errorMessage(err, '操作に失敗しました')).toBe('操作に失敗しました');
		expect(errorMessage(new Error('D1_ERROR: no such table: x'), '失敗')).toBe('失敗');
		expect(log).toHaveBeenCalledTimes(2);
		log.mockRestore();
	});

	test('keeps the reasons that services give in Japanese', () => {
		expect(isInternalDbError(new Error('オーダーが揃っていません'))).toBe(false);
		expect(errorMessage(new Error('オーダーが揃っていません'), '失敗')).toBe(
			'オーダーが揃っていません'
		);
	});
});
