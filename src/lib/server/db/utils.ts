import type { BatchItem } from 'drizzle-orm/batch';
import type { RequestDb } from '#lib/server/repositories/matchStateStore.ts';
import { StatusConflictError, findFailedGuard } from './statusGuard';

/**
 * Runs multiple queries in batches of values to stay under D1's 100 bind variable limit.
 */
export async function batchQuery<TValue, TResult>(
	values: TValue[],
	queryFn: (batch: TValue[]) => Promise<TResult[]>,
	batchSize = 99
): Promise<TResult[]> {
	if (values.length === 0) return [];
	const results: TResult[] = [];
	for (let i = 0; i < values.length; i += batchSize) {
		const batch = values.slice(i, i + batchSize);
		const batchResults = await queryFn(batch);
		results.push(...batchResults);
	}
	return results;
}

/**
 * D1 は 1 つの文にバインドできる値が 100 個まで。複数行の insert は、
 * 1 行で使う値の数から 1 文あたりの行数を決めて分ける。
 */
export const D1_MAX_BOUND_VALUES = 100;

export function chunkRows<T>(rows: T[], valuesPerRow: number): T[][] {
	const size = Math.max(1, Math.floor(D1_MAX_BOUND_VALUES / valuesPerRow));
	const chunks: T[][] = [];
	for (let i = 0; i < rows.length; i += size) chunks.push(rows.slice(i, i + size));
	return chunks;
}

/**
 * db.batch() の型は非空タプル (readonly [BatchItem, ...BatchItem[]]) を要求するが、
 * .map()/spread で作った配列は T[] としてしか推論されずタプルに一致しない。
 * このヘルパーに型アサーションを一箇所へ集約する。
 * 状態の書き換えを含む batch は、先頭に expectStatus(statusGuard.ts)を入れて、これで送る。
 */
export async function batchAll<T extends BatchItem<'sqlite'>>(
	db: RequestDb,
	queries: T[]
): Promise<void> {
	if (queries.length === 0) return;
	try {
		await db.batch(queries as [T, ...T[]]);
	} catch (error) {
		// expectStatus(statusGuard.ts)が断ったのなら、画面に出せる言葉で知らせる
		const guard = findFailedGuard(error, queries);
		if (guard) throw new StatusConflictError(guard.table, guard.id, guard.expected);
		throw error;
	}
}
