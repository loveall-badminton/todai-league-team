/// <reference types="@cloudflare/vitest-plugin/types" />

import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { withBusyRetry } from './busyRetry';

// 本物の D1 で、包んだ binding の prepare / bind / batch が D1 自身と同じに動くこと
describe('withBusyRetry on D1', () => {
	it('runs statements and batches through the wrapper', async () => {
		const db = withBusyRetry(env.DB);
		await db.exec('CREATE TABLE IF NOT EXISTS busy_retry_items (id TEXT PRIMARY KEY, n INTEGER)');
		await db.batch([
			db.prepare('INSERT INTO busy_retry_items (id, n) VALUES (?, ?)').bind('a', 1),
			db.prepare('INSERT INTO busy_retry_items (id, n) VALUES (?, ?)').bind('b', 2)
		]);
		const row = await db
			.prepare('SELECT SUM(n) AS total FROM busy_retry_items')
			.first<{ total: number }>();
		expect(row?.total).toBe(3);
		const { results } = await db.prepare('SELECT id FROM busy_retry_items ORDER BY id').all();
		expect(results.map((r) => r.id)).toEqual(['a', 'b']);
	});
});
