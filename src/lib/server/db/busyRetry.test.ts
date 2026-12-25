import { describe, expect, test, vi } from 'vitest';
import { isBusyError, withBusyRetry } from './busyRetry';

const busy = () => new Error('D1_ERROR: database is locked: SQLITE_BUSY');

/** prepare → bind → run/all/first/raw と batch / exec だけを持つ、仮の D1 */
function fakeD1(failures: number, error: () => Error = busy) {
	let left = failures;
	const calls: string[] = [];
	const attempt = <T>(name: string, value: T) => {
		calls.push(name);
		if (left > 0) {
			left--;
			return Promise.reject(error());
		}
		return Promise.resolve(value);
	};
	const statement = (sql: string, params: unknown[] = []) => ({
		sql,
		params,
		bind: (...values: unknown[]) => statement(sql, values),
		run: () => attempt('run', { success: true, params }),
		all: () => attempt('all', { results: [] }),
		first: () => attempt('first', null),
		raw: () => attempt('raw', [])
	});
	const d1 = {
		prepare: (sql: string) => statement(sql),
		batch: (statements: unknown[]) => attempt('batch', statements),
		exec: (sql: string) => attempt('exec', { count: 1, sql })
	};
	return { d1: d1 as unknown as D1Database, calls };
}

const noSleep = vi.fn(async () => {});

describe('isBusyError', () => {
	test('finds SQLITE_BUSY, also inside a drizzle error', () => {
		expect(isBusyError(busy())).toBe(true);
		expect(isBusyError(new Error('Failed query: delete …', { cause: busy() }))).toBe(true);
	});

	test('leaves other errors alone', () => {
		expect(isBusyError(new Error('UNIQUE constraint failed'))).toBe(false);
		expect(isBusyError('database is locked')).toBe(false);
	});
});

describe('withBusyRetry', () => {
	test('sends a statement again after SQLITE_BUSY, keeping its parameters', async () => {
		const { d1, calls } = fakeD1(2);
		const result = await withBusyRetry(d1, noSleep).prepare('UPDATE t SET a = ?').bind(1).run();
		expect(result).toMatchObject({ success: true, params: [1] });
		expect(calls).toEqual(['run', 'run', 'run']);
	});

	test('gives up after three resends', async () => {
		const { d1, calls } = fakeD1(10);
		await expect(withBusyRetry(d1, noSleep).prepare('SELECT 1').all()).rejects.toThrow(
			'SQLITE_BUSY'
		);
		expect(calls).toHaveLength(4);
	});

	test('does not resend other errors', async () => {
		const { d1, calls } = fakeD1(1, () => new Error('UNIQUE constraint failed'));
		await expect(withBusyRetry(d1, noSleep).prepare('INSERT').run()).rejects.toThrow('UNIQUE');
		expect(calls).toEqual(['run']);
	});

	test('passes D1 its own statements in a batch, and resends the batch', async () => {
		const { d1, calls } = fakeD1(1);
		const db = withBusyRetry(d1, noSleep);
		const statements = [db.prepare('A').bind(1), db.prepare('B')];
		const sent = (await db.batch(statements)) as unknown as { sql: string }[];
		expect(calls).toEqual(['batch', 'batch']);
		expect(sent.map((s) => s.sql)).toEqual(['A', 'B']);
		expect(sent[0]).not.toBe(statements[0]);
	});

	test('resends first, raw and exec too', async () => {
		const { d1 } = fakeD1(3);
		const db = withBusyRetry(d1, noSleep);
		await expect(db.prepare('A').first()).resolves.toBeNull();
		await expect(db.prepare('A').raw()).resolves.toEqual([]);
		await expect(db.exec('A')).resolves.toMatchObject({ count: 1 });
	});
});
