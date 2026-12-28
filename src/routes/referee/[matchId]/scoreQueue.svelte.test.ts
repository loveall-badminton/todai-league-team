// $state を使うクラスなので client(ブラウザ)プロジェクトで動かす(*.svelte.test.ts)
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { PendingScore } from './pendingScores';
import { ScoreQueue, type ScoreQueueOptions, type SendResult } from './scoreQueue.svelte';

const STORAGE_KEY = 'referee-pending-scores:test';
const queues: ScoreQueue[] = [];

function key(n: number) {
	return `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
}

function recorded(item: PendingScore): SendResult {
	return {
		scorePayload: { state: { lastSeqNo: item.observedSeqNo + 1 } }
	} as unknown as SendResult;
}

function createQueue(options: Partial<ScoreQueueOptions> = {}) {
	let n = 0;
	const onRecorded = vi.fn();
	const onDropped = vi.fn();
	const queue = new ScoreQueue({
		storageKey: () => STORAGE_KEY,
		send: async (item) => recorded(item),
		onRecorded,
		onDropped,
		newKey: () => key(++n),
		now: () => '2026-12-01T10:00:00.000Z',
		retryDelaysMs: [10, 20],
		slowAfterMs: 20,
		...options
	});
	queues.push(queue);
	return { queue, onRecorded, onDropped };
}

/** 次の送信を待たせておき、あとで結果を返す */
function deferredSends() {
	const waiting: {
		item: PendingScore;
		resolve: (r: SendResult) => void;
		reject: (e: unknown) => void;
	}[] = [];
	const send = vi.fn(
		(item: PendingScore) =>
			new Promise<SendResult>((resolve, reject) => waiting.push({ item, resolve, reject }))
	);
	return { send, waiting };
}

afterEach(() => {
	for (const queue of queues.splice(0)) queue.dispose();
	localStorage.removeItem(STORAGE_KEY);
});

describe('ScoreQueue', () => {
	test('sends each point with its own key and seqNo, oldest first', async () => {
		const { send, waiting } = deferredSends();
		const { queue, onRecorded } = createQueue({ send });

		queue.add({ type: 'rally_won', side: 'A' }, 'A 得点', 7);
		queue.add({ type: 'rally_won', side: 'B' }, 'B 得点', 8);

		// 1 件ずつ送る
		await vi.waitFor(() => expect(waiting).toHaveLength(1));
		expect(waiting[0].item).toMatchObject({ key: key(1), observedSeqNo: 7, attempted: true });
		waiting[0].resolve(recorded(waiting[0].item));

		await vi.waitFor(() => expect(waiting).toHaveLength(2));
		expect(waiting[1].item).toMatchObject({ key: key(2), observedSeqNo: 8 });
		waiting[1].resolve(recorded(waiting[1].item));

		await vi.waitFor(() => expect(queue.items).toEqual([]));
		expect(onRecorded).toHaveBeenCalledTimes(2);
		expect(queue.status).toBe('idle');
	});

	test('keeps taking points while it cannot send, and sends them all once it can', async () => {
		let online = false;
		const send = vi.fn(async (item: PendingScore) => {
			if (!online) throw new TypeError('Failed to fetch');
			return recorded(item);
		});
		const { queue, onRecorded } = createQueue({ send, retryDelaysMs: [60_000] });

		queue.add({ type: 'rally_won', side: 'A' }, 'A 得点', 7);
		await vi.waitFor(() => expect(queue.status).toBe('waiting'));
		queue.add({ type: 'rally_won', side: 'A' }, 'A 得点', 8);
		queue.add({ type: 'rally_won', side: 'B' }, 'B 得点', 9);

		expect(queue.items.map((i) => i.observedSeqNo)).toEqual([7, 8, 9]);
		expect(queue.showStatus).toBe(true);
		expect(queue.failures).toBe(1);
		// 送り直しを待っているあいだは、新しい点を送らない(順番を守る)
		expect(send).toHaveBeenCalledTimes(1);

		online = true;
		window.dispatchEvent(new Event('online'));

		await vi.waitFor(() => expect(queue.items).toEqual([]));
		expect(send.mock.calls.map(([i]) => i.key)).toEqual([key(1), key(1), key(2), key(3)]);
		expect(onRecorded).toHaveBeenCalledTimes(3);
		expect(queue.failures).toBe(0);
	});

	test('sends again on its own after a while', async () => {
		let calls = 0;
		const send = vi.fn(async (item: PendingScore): Promise<SendResult> => {
			calls += 1;
			return calls < 3 ? { error: '記録されたか分かりません', retryable: true } : recorded(item);
		});
		const { queue } = createQueue({ send });

		queue.add({ type: 'rally_won', side: 'A' }, 'A 得点', 7);

		await vi.waitFor(() => expect(queue.items).toEqual([]));
		expect(send).toHaveBeenCalledTimes(3);
		expect(new Set(send.mock.calls.map(([i]) => i.key))).toEqual(new Set([key(1)]));
	});

	test.each([
		[{ error: '他の端末で記録されました', conflict: true }, { kind: 'conflict' }],
		[{ error: '試合中ではありません' }, { kind: 'rejected', error: '試合中ではありません' }]
	])('drops every point it holds when the server refuses one (%o)', async (result, reason) => {
		const { send, waiting } = deferredSends();
		const { queue, onDropped } = createQueue({ send });

		queue.add({ type: 'rally_won', side: 'A' }, 'A 得点', 7);
		queue.add({ type: 'rally_won', side: 'B' }, 'B 得点', 8);
		await vi.waitFor(() => expect(waiting).toHaveLength(1));
		waiting[0].resolve(result);

		await vi.waitFor(() => expect(onDropped).toHaveBeenCalled());
		expect(onDropped.mock.calls[0][0].map((i: PendingScore) => i.label)).toEqual([
			'A 得点',
			'B 得点'
		]);
		expect(onDropped.mock.calls[0][1]).toEqual(reason);
		expect(queue.items).toEqual([]);
		expect(send).toHaveBeenCalledTimes(1);
	});

	test('keeps the points on the device and sends them after the page is opened again', async () => {
		const first = createQueue({ send: async () => ({ error: '通信できません', retryable: true }) });
		first.queue.add({ type: 'rally_won', side: 'A' }, 'A 得点', 7);
		await vi.waitFor(() => expect(first.queue.status).toBe('waiting'));
		first.queue.dispose();

		const send = vi.fn(async (item: PendingScore) => recorded(item));
		const second = createQueue({ send });
		expect(second.queue.items).toEqual([]);
		second.queue.load();

		await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
		expect(send.mock.calls[0][0]).toMatchObject({ key: key(1), observedSeqNo: 7, attempted: true });
		await vi.waitFor(() => expect(second.queue.items).toEqual([]));
		expect(localStorage.getItem(STORAGE_KEY)).toBe('[]');
	});

	test('takes back only a point it has not sent yet', async () => {
		const { send, waiting } = deferredSends();
		const { queue } = createQueue({ send });

		queue.add({ type: 'rally_won', side: 'A' }, 'A 得点', 7);
		await vi.waitFor(() => expect(waiting).toHaveLength(1));
		queue.add({ type: 'rally_won', side: 'B' }, 'B 得点', 8);

		expect(queue.removeLast()).toBe(true);
		expect(queue.items.map((i) => i.label)).toEqual(['A 得点']);
		// 送信中の点は、記録されたか分からないので消さない
		expect(queue.removeLast()).toBe(false);
		expect(queue.items).toHaveLength(1);
	});

	test('discards everything it holds when the referee asks', async () => {
		const { send, waiting } = deferredSends();
		const { queue, onDropped } = createQueue({ send });

		queue.add({ type: 'rally_won', side: 'A' }, 'A 得点', 7);
		queue.add({ type: 'rally_won', side: 'B' }, 'B 得点', 8);
		await vi.waitFor(() => expect(waiting).toHaveLength(1));

		await queue.discard();

		expect(queue.items).toEqual([]);
		expect(onDropped).toHaveBeenCalledWith(expect.any(Array), { kind: 'discarded' });
		// 送信中だった点の結果が後から届いても、何もしない
		waiting[0].resolve(recorded(waiting[0].item));
		await new Promise((r) => setTimeout(r, 0));
		expect(send).toHaveBeenCalledTimes(1);
	});

	test('shows that it is sending only when sending takes a while', async () => {
		const { send, waiting } = deferredSends();
		const { queue } = createQueue({ send });

		queue.add({ type: 'rally_won', side: 'A' }, 'A 得点', 7);
		await vi.waitFor(() => expect(queue.status).toBe('sending'));
		expect(queue.showStatus).toBe(false);
		await vi.waitFor(() => expect(queue.showStatus).toBe(true));

		waiting[0].resolve(recorded(waiting[0].item));
		await vi.waitFor(() => expect(queue.showStatus).toBe(false));
	});
});
