import { afterEach, describe, expect, test, vi } from 'vitest';
import { createRealtimeQueryFlow } from './queryFlow';
import type { RealtimeUpdate } from './updates';

function update(partial: Partial<RealtimeUpdate> = {}): RealtimeUpdate {
	return {
		topics: ['schedule'],
		source: 'live',
		channel: 'live-board',
		...partial
	};
}

describe('createRealtimeQueryFlow', () => {
	afterEach(() => {
		vi.useRealTimers();
	});

	test('does not refresh when websocket update is fully applied locally', async () => {
		const refresh = vi.fn(async () => undefined);
		const handle = createRealtimeQueryFlow({
			refresh,
			applyUpdate: () => 'applied'
		});

		await handle(update());

		expect(refresh).not.toHaveBeenCalled();
	});

	test('updates during a refresh lead to exactly one more refresh after it', async () => {
		const refresh = vi.fn(
			() =>
				new Promise<void>((resolve) => {
					setTimeout(resolve, 10);
				})
		);
		const handle = createRealtimeQueryFlow({
			refresh,
			applyUpdate: () => 'refresh'
		});

		// 1 つ目が取り直しを始め、2 つ目と 3 つ目はその最中に届く。
		// 最中に届いた分は 1 つ目の結果に入っていないかもしれないので、もう一度だけ取り直す
		await Promise.all([handle(update()), handle(update()), handle(update())]);

		expect(refresh).toHaveBeenCalledTimes(2);
	});

	test('a single update refreshes once', async () => {
		const refresh = vi.fn(async () => undefined);
		const handle = createRealtimeQueryFlow({ refresh, applyUpdate: () => 'refresh' });

		await handle(update());

		expect(refresh).toHaveBeenCalledTimes(1);
	});

	test('a refresh started after the previous one finished is not merged into it', async () => {
		const refresh = vi.fn(async () => undefined);
		const handle = createRealtimeQueryFlow({ refresh, applyUpdate: () => 'refresh' });

		await handle(update());
		await handle(update());

		expect(refresh).toHaveBeenCalledTimes(2);
	});

	test('a poll update always refreshes, without asking applyUpdate or shouldRefresh', async () => {
		const refresh = vi.fn(async () => undefined);
		const applyUpdate = vi.fn(() => 'ignore' as const);
		const shouldRefresh = vi.fn(() => false);
		const handle = createRealtimeQueryFlow({ refresh, applyUpdate, shouldRefresh });

		await handle(update({ source: 'poll' }));

		expect(refresh).toHaveBeenCalledTimes(1);
		expect(applyUpdate).not.toHaveBeenCalled();
		expect(shouldRefresh).not.toHaveBeenCalled();
	});

	test('live updates and catch-up polls ask for a fresh read; a plain poll does not', async () => {
		const refresh = vi.fn(async () => undefined);
		const handle = createRealtimeQueryFlow({
			refresh,
			applyUpdate: () => 'refresh',
			debounceMs: 0
		});

		await handle(update({ source: 'poll', fresh: true }));
		await handle(update({ source: 'poll' }));
		await handle(update());

		expect(refresh.mock.calls).toEqual([[{ fresh: true }], [{ fresh: false }], [{ fresh: true }]]);
	});

	test('a catch-up that arrives during a refresh makes the follow-up refresh fresh', async () => {
		const refresh = vi.fn(
			() =>
				new Promise<void>((resolve) => {
					setTimeout(resolve, 10);
				})
		);
		const handle = createRealtimeQueryFlow({
			refresh,
			applyUpdate: () => 'refresh',
			debounceMs: 0
		});

		// 定期の取り直しの最中に取りこぼしの合図が来たら、そのあとの1回はエッジを通さない
		await Promise.all([
			handle(update({ source: 'poll' })),
			handle(update({ source: 'poll', fresh: true }))
		]);

		expect(refresh.mock.calls).toEqual([[{ fresh: false }], [{ fresh: true }]]);
	});

	test('a failed refresh rejects and does not block the next one', async () => {
		const refresh = vi
			.fn<() => Promise<void>>()
			.mockRejectedValueOnce(new Error('offline'))
			.mockResolvedValue(undefined);
		const handle = createRealtimeQueryFlow({ refresh, applyUpdate: () => 'refresh' });

		await expect(handle(update())).rejects.toThrow('offline');
		await handle(update());

		expect(refresh).toHaveBeenCalledTimes(2);
	});

	test('uses shouldRefresh when no local apply path exists', async () => {
		vi.useFakeTimers();
		const refresh = vi.fn(async () => undefined);
		const handle = createRealtimeQueryFlow({
			refresh,
			shouldRefresh: (incoming) => incoming.topics.includes('score')
		});

		await handle(update({ topics: ['schedule'] }));
		await handle(update({ topics: ['score'] }));
		vi.advanceTimersByTime(200);

		expect(refresh).toHaveBeenCalledTimes(1);
		vi.useRealTimers();
	});

	test('shouldRefresh returning false skips the refresh', async () => {
		const refresh = vi.fn(async () => undefined);
		const handle = createRealtimeQueryFlow({
			refresh,
			shouldRefresh: () => false
		});

		await handle(update());

		expect(refresh).not.toHaveBeenCalled();
	});

	test('zero debounceMs refreshes immediately', async () => {
		const refresh = vi.fn(async () => undefined);
		const handle = createRealtimeQueryFlow({
			refresh,
			debounceMs: 0
		});

		await handle(update());

		expect(refresh).toHaveBeenCalledTimes(1);
	});

	test('refresh result cancels a pending debounced refresh', async () => {
		vi.useFakeTimers();
		const refresh = vi.fn(async () => undefined);
		const handle = createRealtimeQueryFlow({
			refresh,
			applyUpdate: (incoming) => (incoming.topics.includes('score') ? 'refresh' : 'ignore'),
			shouldRefresh: () => true
		});

		await handle(update({ topics: ['schedule'] }));
		await handle(update({ topics: ['score'] }));

		expect(refresh).toHaveBeenCalledTimes(1);

		vi.advanceTimersByTime(200);
		expect(refresh).toHaveBeenCalledTimes(1);
		vi.useRealTimers();
	});
});
