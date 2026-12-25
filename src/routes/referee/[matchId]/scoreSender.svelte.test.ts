import { error } from '@sveltejs/kit';
// $state を使うクラスなので client(ブラウザ)プロジェクトで動かす(*.svelte.test.ts)
import { afterEach, describe, expect, test, vi } from 'vitest';
import { ScoreSender, type ActionMeta, type SendOutcome } from './scoreSender.svelte';
import { NETWORK_ERROR_MESSAGE } from '#lib/utils/errorMessage.ts';

const senders: ScoreSender[] = [];

function createSender(options: Partial<ConstructorParameters<typeof ScoreSender>[0]> = {}) {
	let key = 0;
	const onResult = vi.fn();
	const onDiscard = vi.fn();
	const sender = new ScoreSender({
		getObservedSeqNo: () => 7,
		onResult,
		onDiscard,
		newKey: () => `key-${++key}`,
		retryDelaysMs: [10, 10],
		slowAfterMs: 20,
		...options
	});
	senders.push(sender);
	return { sender, onResult, onDiscard };
}

afterEach(() => {
	for (const sender of senders.splice(0)) sender.dispose();
});

describe('ScoreSender', () => {
	test('sends the key and the seqNo shown, then hands over the result', async () => {
		const { sender, onResult } = createSender();
		const request = vi.fn(async (meta: ActionMeta): Promise<SendOutcome> => {
			expect(sender.busy).toBe(true);
			return { scorePayload: meta };
		});

		await sender.send('A 得点', request);

		expect(request).toHaveBeenCalledWith({ idempotencyKey: 'key-1', observedSeqNo: 7 });
		expect(onResult).toHaveBeenCalledWith({
			scorePayload: { idempotencyKey: 'key-1', observedSeqNo: 7 }
		});
		expect(sender.pending).toBeNull();
	});

	test('hands over a definite rejection without resending', async () => {
		const { sender, onResult } = createSender();
		const request = vi.fn(async () => ({ error: '他の端末で先に…', conflict: true }));

		await sender.send('A 得点', request);

		expect(request).toHaveBeenCalledTimes(1);
		expect(onResult).toHaveBeenCalledWith({ error: '他の端末で先に…', conflict: true });
		expect(sender.busy).toBe(false);
	});

	test('resends with the same key after a network failure, and records once', async () => {
		const { sender, onResult } = createSender();
		const metas: ActionMeta[] = [];
		const request = vi.fn(async (meta: ActionMeta): Promise<SendOutcome> => {
			metas.push(meta);
			if (metas.length === 1) throw new TypeError('Failed to fetch');
			return { scorePayload: 'ok' };
		});

		await sender.send('A 得点', request);
		expect(sender.pending).toMatchObject({
			label: 'A 得点',
			status: 'waiting',
			attempts: 1,
			// ブラウザーの英語の文言ではなく、日本語で出す
			lastError: NETWORK_ERROR_MESSAGE,
			gaveUp: false
		});
		expect(sender.showStatus).toBe(true);

		await vi.waitFor(() => expect(onResult).toHaveBeenCalledTimes(1));
		expect(metas).toEqual([
			{ idempotencyKey: 'key-1', observedSeqNo: 7 },
			{ idempotencyKey: 'key-1', observedSeqNo: 7 }
		]);
		expect(sender.pending).toBeNull();
	});

	test('resends a result that the server marked as unknown', async () => {
		const { sender, onResult } = createSender();
		const request = vi
			.fn<() => Promise<SendOutcome>>()
			.mockResolvedValueOnce({ error: 'timed out', retryable: true })
			.mockResolvedValueOnce({ scorePayload: 'ok' });

		await sender.send('取り消し', request);
		await vi.waitFor(() => expect(onResult).toHaveBeenCalledWith({ scorePayload: 'ok' }));
		expect(request).toHaveBeenCalledTimes(2);
	});

	test('stops resending by itself after the last delay and waits for the referee', async () => {
		const { sender, onResult } = createSender();
		const request = vi.fn(async (): Promise<SendOutcome> => {
			throw new TypeError('Failed to fetch');
		});

		await sender.send('A 得点', request);
		await vi.waitFor(() => expect(sender.pending?.gaveUp).toBe(true));
		expect(request).toHaveBeenCalledTimes(3);

		request.mockResolvedValueOnce({ scorePayload: 'ok' });
		await sender.retry();
		expect(request).toHaveBeenCalledTimes(4);
		expect(onResult).toHaveBeenCalledWith({ scorePayload: 'ok' });
	});

	test('resends when the device comes back online', async () => {
		const { sender, onResult } = createSender({ retryDelaysMs: [] });
		const request = vi
			.fn<() => Promise<SendOutcome>>()
			.mockRejectedValueOnce(new TypeError('Failed to fetch'))
			.mockResolvedValueOnce({ scorePayload: 'ok' });

		await sender.send('A 得点', request);
		expect(sender.pending?.gaveUp).toBe(true);

		window.dispatchEvent(new Event('online'));
		await vi.waitFor(() => expect(onResult).toHaveBeenCalledWith({ scorePayload: 'ok' }));
	});

	test('ignores new actions while one is pending', async () => {
		const { sender } = createSender({ retryDelaysMs: [] });
		await sender.send('A 得点', async () => {
			throw new TypeError('Failed to fetch');
		});
		const second = vi.fn(async (): Promise<SendOutcome> => ({ scorePayload: 'ok' }));

		await sender.send('B 得点', second);

		expect(second).not.toHaveBeenCalled();
		expect(sender.pending?.label).toBe('A 得点');
	});

	test('discarding drops the pending action and reloads, even if a late answer arrives', async () => {
		const { sender, onResult, onDiscard } = createSender();
		let answer: (outcome: SendOutcome) => void = () => {};
		const sending = sender.send(
			'A 得点',
			() => new Promise<SendOutcome>((resolve) => (answer = resolve))
		);
		await vi.waitFor(() => expect(sender.showStatus).toBe(true));
		expect(sender.pending?.status).toBe('sending');

		await sender.discard();
		answer({ scorePayload: 'late' });
		await sending;

		expect(onDiscard).toHaveBeenCalledTimes(1);
		expect(onResult).not.toHaveBeenCalled();
		expect(sender.busy).toBe(false);
	});

	test('reads the message of an HTTP error thrown by a remote function', async () => {
		const { sender } = createSender({ retryDelaysMs: [] });
		await sender.send('A 得点', async () => error(500, 'Internal Error'));
		expect(sender.pending?.lastError).toBe('Internal Error');
	});
});
