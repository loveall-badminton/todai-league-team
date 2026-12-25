import { describe, expect, test, vi } from 'vitest';
import { LiveEventLog, type RefreshableSource } from './liveEventLog.svelte';

// 状態は受け取ったイベントの連番の列。apply は連番がつながるときだけ足す
type Log = number[];

function applySeq(state: Log, seq: number): Log | 'gap' | null {
	const last = state.at(-1) ?? 0;
	if (seq <= last) return null;
	if (seq !== last + 1) return 'gap';
	return [...state, seq];
}

/** refresh() のたびに次の結果を返す出どころ。resolve を呼ぶまで返らない */
function controlledSource(results: Log[]) {
	const resolvers: (() => void)[] = [];
	let index = 0;
	const source: { current: Log | undefined } & RefreshableSource<Log> & {
			resolveNext(): Promise<void>;
		} = {
		current: undefined,
		refresh: vi.fn(() => {
			const result = results[index++];
			return new Promise<void>((resolve) => {
				resolvers.push(() => {
					source.current = result;
					resolve();
				});
			});
		}),
		async resolveNext() {
			resolvers.shift()?.();
			await Promise.resolve();
			await Promise.resolve();
		}
	};
	return source;
}

describe('LiveEventLog', () => {
	test('creates the source once and refetches it on every load', async () => {
		const source = controlledSource([[1], [1, 2]]);
		const factory = vi.fn(() => source);
		const log = new LiveEventLog({ source: factory, apply: applySeq });

		const first = log.load();
		await source.resolveNext();
		await first;
		const second = log.load();
		await source.resolveNext();
		await second;

		expect(factory).toHaveBeenCalledTimes(1);
		expect(source.refresh).toHaveBeenCalledTimes(2);
		expect(log.current).toEqual([1, 2]);
	});

	test('ignores events before the first load', () => {
		const log = new LiveEventLog({ source: () => controlledSource([]), apply: applySeq });
		expect(log.push(1)).toBe('ignore');
		expect(log.current).toBeNull();
	});

	test('appends contiguous events and reports a gap', async () => {
		const source = controlledSource([[1]]);
		const log = new LiveEventLog({ source: () => source, apply: applySeq });
		const loading = log.load();
		await source.resolveNext();
		await loading;

		expect(log.push(2)).toBe('applied');
		expect(log.push(2)).toBe('ignore');
		expect(log.push(4)).toBe('gap');
		expect(log.current).toEqual([1, 2]);
	});

	test('replays events received while loading onto the loaded result', async () => {
		const source = controlledSource([[1, 2]]);
		const log = new LiveEventLog({ source: () => source, apply: applySeq });
		const loading = log.load();
		expect(log.loading).toBe(true);
		// 2 は結果に含まれている。3 はリクエストのあとに入った点
		log.push(2);
		log.push(3);
		await source.resolveNext();
		await loading;

		expect(log.loading).toBe(false);
		expect(log.current).toEqual([1, 2, 3]);
	});

	test('uses only the result of the latest load', async () => {
		const source = controlledSource([[1], [1, 2, 3]]);
		const log = new LiveEventLog({ source: () => source, apply: applySeq });
		const older = log.load();
		const newer = log.load();
		await source.resolveNext();
		await source.resolveNext();
		await Promise.all([older, newer]);

		expect(log.current).toEqual([1, 2, 3]);
	});

	test('reloads once when buffered events cannot be joined to the result', async () => {
		const source = controlledSource([[1], [1, 2, 3]]);
		const log = new LiveEventLog({ source: () => source, apply: applySeq });
		const loading = log.load();
		log.push(3);
		await source.resolveNext();
		await source.resolveNext();
		await loading;

		expect(source.refresh).toHaveBeenCalledTimes(2);
		expect(log.current).toEqual([1, 2, 3]);
	});

	test('rethrows a failed load and stops buffering', async () => {
		const log = new LiveEventLog<Log, number>({
			source: () => ({ current: undefined, refresh: () => Promise.reject(new Error('offline')) }),
			apply: applySeq
		});
		await expect(log.load()).rejects.toThrow('offline');
		expect(log.loading).toBe(false);
		expect(log.push(1)).toBe('ignore');
	});

	test('reset drops the state', async () => {
		const source = controlledSource([[1]]);
		const log = new LiveEventLog({ source: () => source, apply: applySeq });
		const loading = log.load();
		await source.resolveNext();
		await loading;
		log.reset();
		expect(log.current).toBeNull();
		expect(log.push(2)).toBe('ignore');
	});

	test('a fresh load reads freshSource; a plain load reads the source', async () => {
		const source = controlledSource([[1]]);
		const freshSource = vi.fn(async () => [1, 2]);
		const log = new LiveEventLog<Log, number>({
			source: () => source,
			freshSource,
			apply: applySeq
		});

		await log.load({ fresh: true });
		expect(log.current).toEqual([1, 2]);
		expect(source.refresh).not.toHaveBeenCalled();

		const plain = log.load();
		await source.resolveNext();
		await plain;
		expect(log.current).toEqual([1]);
		expect(freshSource).toHaveBeenCalledTimes(1);
	});

	test('a gap found while loading is retried with freshSource', async () => {
		// エッジの古い値 [1] を読んでいる間に 3 が届き、2 が抜ける
		const source = controlledSource([[1]]);
		const freshSource = vi.fn(async () => [1, 2, 3]);
		const log = new LiveEventLog<Log, number>({
			source: () => source,
			freshSource,
			apply: applySeq
		});

		const loading = log.load();
		log.push(3);
		await source.resolveNext();
		await loading;

		expect(freshSource).toHaveBeenCalledTimes(1);
		expect(log.current).toEqual([1, 2, 3]);
	});
});
