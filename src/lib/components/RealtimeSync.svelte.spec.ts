import { page } from 'vitest/browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { LiveChannelOptions } from '#lib/realtime/liveChannel.svelte.ts';
import RealtimeSync from './RealtimeSync.svelte';

const channels = vi.hoisted(() => ({
	last: null as null | { options: LiveChannelOptions; close: ReturnType<typeof vi.fn> }
}));

vi.mock('$app/env', () => ({ dev: false }));
vi.mock('#lib/realtime/sharedLiveChannel.ts', () => ({
	subscribeSharedLiveChannel: (options: LiveChannelOptions) => {
		const close = vi.fn();
		channels.last = { options, close };
		return { status: 'connecting', close, reconnect: vi.fn() };
	}
}));

function setChannelStatus(status: 'open' | 'closed') {
	channels.last?.options.onStatusChange?.(status);
}

describe('RealtimeSync.svelte', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		channels.last = null;
	});
	afterEach(() => vi.useRealTimers());

	it('catches up once when the WebSocket opens, and again after it was lost', async () => {
		const refresh = vi.fn();
		render(RealtimeSync, { props: { topics: ['score'], refresh, pollInterval: 1000 } });
		await expect.element(page.getByRole('switch', { name: '接続中' })).toBeInTheDocument();

		setChannelStatus('open');
		await expect.element(page.getByRole('switch', { name: 'ライブ更新' })).toBeInTheDocument();
		await vi.waitFor(() => expect(refresh).toHaveBeenCalledWith({ fresh: true }));
		const afterFirstOpen = refresh.mock.calls.length;

		// つながっているあいだは取り直さない
		await vi.advanceTimersByTimeAsync(10_000);
		expect(refresh).toHaveBeenCalledTimes(afterFirstOpen);

		setChannelStatus('closed');
		await expect.element(page.getByRole('switch', { name: '接続中' })).toBeInTheDocument();
		setChannelStatus('open');
		await vi.waitFor(() => expect(refresh.mock.calls.length).toBeGreaterThan(afterFirstOpen));
	});

	it('shows polling after 5 seconds without a connection, and polls meanwhile', async () => {
		const refresh = vi.fn();
		render(RealtimeSync, { props: { topics: ['score'], refresh, pollInterval: 1000 } });

		await vi.advanceTimersByTimeAsync(5_000);
		await expect.element(page.getByRole('switch', { name: '定期更新中' })).toBeInTheDocument();
		await vi.waitFor(() => expect(refresh).toHaveBeenCalled());
	});

	// 定期更新のあいだに取り直しが失敗しても、次の定期更新は止まらない。失敗は表示に出す
	it('keeps polling after a failed refresh and says the page is not updating', async () => {
		const refresh = vi
			.fn()
			.mockRejectedValueOnce(new Error('offline'))
			.mockResolvedValue(undefined);
		render(RealtimeSync, { props: { topics: ['score'], refresh, pollInterval: 1000 } });

		await vi.advanceTimersByTimeAsync(2_000);
		await expect
			.element(page.getByRole('switch', { name: '更新できていません' }))
			.toBeInTheDocument();
		await vi.advanceTimersByTimeAsync(5_000);
		expect(refresh.mock.calls.length).toBeGreaterThan(1);
		await expect.element(page.getByRole('switch', { name: '定期更新中' })).toBeInTheDocument();
	});

	// つながっているときに取り直しが失敗したら、少し待って取り直す
	it('retries a failed refresh while connected', async () => {
		const refresh = vi.fn().mockRejectedValueOnce(new Error('500')).mockResolvedValue(undefined);
		render(RealtimeSync, { props: { topics: ['score'], refresh, pollInterval: 1000 } });

		setChannelStatus('open');
		await expect
			.element(page.getByRole('switch', { name: '更新できていません' }))
			.toBeInTheDocument();
		await vi.advanceTimersByTimeAsync(3_000);
		expect(refresh).toHaveBeenCalledTimes(2);
		await expect.element(page.getByRole('switch', { name: 'ライブ更新' })).toBeInTheDocument();
	});

	it('stops everything when turned off, and starts connecting again when turned on', async () => {
		const refresh = vi.fn();
		render(RealtimeSync, { props: { topics: ['score'], refresh, pollInterval: 1000 } });
		const first = channels.last;

		await page.getByRole('switch').click();
		await expect.element(page.getByRole('switch', { name: '自動更新オフ' })).toBeInTheDocument();
		expect(first?.close).toHaveBeenCalled();
		refresh.mockClear();
		await vi.advanceTimersByTimeAsync(20_000);
		expect(refresh).not.toHaveBeenCalled();
		// 切っているあいだに WebSocket の知らせが遅れて届いても、オフのまま
		first?.options.onStatusChange?.('open');
		await expect.element(page.getByRole('switch', { name: '自動更新オフ' })).toBeInTheDocument();

		await page.getByRole('switch').click();
		await expect.element(page.getByRole('switch', { name: '接続中' })).toBeInTheDocument();
		expect(channels.last).not.toBe(first);
	});
});
