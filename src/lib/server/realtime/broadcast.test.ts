import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
	const sent: string[] = [];
	const pending = new Map<string, () => void>();
	const tasks: Promise<unknown>[] = [];
	const getByName = vi.fn((channel: string) => ({
		fetch: vi.fn(
			() =>
				new Promise<Response>((resolve) => {
					sent.push(channel);
					pending.set(channel, () => resolve(new Response(null, { status: 200 })));
				})
		)
	}));
	return { sent, pending, tasks, getByName };
});

vi.mock('cloudflare:workers', () => ({
	env: { LIVE_BOARD: { getByName: mocks.getByName } },
	waitUntil: (task: Promise<unknown>) => mocks.tasks.push(task)
}));

import { LIVE_BOARD_CHANNEL, matchChannel, tieChannel } from '#lib/realtime/channels.ts';
import { notifyLiveBoard, notifyScoreChange, notifyTie } from './broadcast';

beforeEach(() => {
	mocks.sent.length = 0;
	mocks.pending.clear();
	mocks.tasks.length = 0;
});

describe('broadcast order', () => {
	it('notifies the tie channel only after the global channel has received the message', async () => {
		notifyTie('t1', ['schedule']);

		await vi.waitFor(() => expect(mocks.sent).toEqual([LIVE_BOARD_CHANNEL]));
		mocks.pending.get(LIVE_BOARD_CHANNEL)!();
		await vi.waitFor(() => expect(mocks.sent).toEqual([LIVE_BOARD_CHANNEL, tieChannel('t1')]));
		mocks.pending.get(tieChannel('t1'))!();
		await Promise.all(mocks.tasks);
	});

	it('does the same for score changes', async () => {
		notifyScoreChange('m1', ['score']);

		await vi.waitFor(() => expect(mocks.sent).toEqual([LIVE_BOARD_CHANNEL]));
		mocks.pending.get(LIVE_BOARD_CHANNEL)!();
		await vi.waitFor(() => expect(mocks.sent).toEqual([LIVE_BOARD_CHANNEL, matchChannel('m1')]));
		mocks.pending.get(matchChannel('m1'))!();
		await Promise.all(mocks.tasks);
	});

	it('sends a global-only message once', async () => {
		notifyLiveBoard(['standings']);

		await vi.waitFor(() => expect(mocks.sent).toEqual([LIVE_BOARD_CHANNEL]));
		mocks.pending.get(LIVE_BOARD_CHANNEL)!();
		await Promise.all(mocks.tasks);
		expect(mocks.sent).toEqual([LIVE_BOARD_CHANNEL]);
	});
});
