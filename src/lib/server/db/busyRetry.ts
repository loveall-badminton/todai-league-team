/**
 * D1 が「database is locked(SQLITE_BUSY)」で断った問い合わせを、少し待って送り直す。
 *
 * SQLITE_BUSY はロックが取れずに実行されなかったという意味なので、送り直しても二重には書かれない
 * (batch も、まとめて実行されないか、まとめて実行されるかのどちらか)。
 * 手元では app とリアルタイム用 Worker の 2 つのプロセスが同じ SQLite のファイルに書くので、
 * 書き込みが重なるとこのエラーになる。ほかのエラーは送り直さずにそのまま投げる。
 */

const RETRY_DELAYS_MS = [50, 150, 400];

export function isBusyError(err: unknown): boolean {
	const seen = new Set<unknown>();
	let current: unknown = err;
	// drizzle は D1 のエラーを cause に包むので、たどって調べる
	while (current instanceof Error && !seen.has(current)) {
		if (/SQLITE_BUSY|database is locked/i.test(current.message)) return true;
		seen.add(current);
		current = current.cause;
	}
	return false;
}

async function withRetry<T>(
	run: () => Promise<T>,
	sleep: (ms: number) => Promise<void>
): Promise<T> {
	for (let attempt = 0; ; attempt++) {
		try {
			return await run();
		} catch (err) {
			const delay = RETRY_DELAYS_MS[attempt];
			if (delay === undefined || !isBusyError(err)) throw err;
			await sleep(delay);
		}
	}
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** D1 の binding を包む。prepare / bind / run / all / raw / first / batch / exec が送り直しの対象 */
export function withBusyRetry(d1: D1Database, sleep = defaultSleep): D1Database {
	// batch には D1 自身の文を渡す(包んだ文を渡さない)
	const originals = new WeakMap<object, D1PreparedStatement>();

	function wrapStatement(statement: D1PreparedStatement): D1PreparedStatement {
		const wrapped = new Proxy(statement, {
			get(target, prop) {
				if (prop === 'bind') {
					return (...values: unknown[]) => wrapStatement(target.bind(...values));
				}
				if (prop === 'run' || prop === 'all' || prop === 'raw' || prop === 'first') {
					return (...args: unknown[]) =>
						withRetry(
							() => (target[prop] as (...a: unknown[]) => Promise<unknown>).apply(target, args),
							sleep
						);
				}
				const value = Reflect.get(target, prop, target);
				return typeof value === 'function' ? value.bind(target) : value;
			}
		});
		originals.set(wrapped, statement);
		return wrapped;
	}

	return new Proxy(d1, {
		get(target, prop) {
			if (prop === 'prepare') {
				return (query: string) => wrapStatement(target.prepare(query));
			}
			if (prop === 'batch') {
				return (statements: D1PreparedStatement[]) =>
					withRetry(() => target.batch(statements.map((s) => originals.get(s) ?? s)), sleep);
			}
			if (prop === 'exec') {
				return (query: string) => withRetry(() => target.exec(query), sleep);
			}
			const value = Reflect.get(target, prop, target);
			return typeof value === 'function' ? value.bind(target) : value;
		}
	});
}
