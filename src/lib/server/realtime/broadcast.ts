import { dev } from '$app/env';
import { env, waitUntil } from 'cloudflare:workers';
import {
	ALL_LIVE_TOPICS,
	LIVE_BOARD_CHANNEL,
	createLiveUpdatedMessage,
	matchChannel,
	tieChannel,
	type LiveTopic
} from '#lib/realtime/channels.ts';
import type { LiveMessage, LiveUpdateData } from '#lib/realtime/channels.ts';
import { now as nowIso } from '#lib/utils/now.ts';
import { partyRoomHeader } from '#lib/server/realtime/partyRoom.ts';
import { errorMessage } from '#lib/utils/errorMessage.ts';
import { sleep } from '#lib/utils/sleep.ts';

function emit(
	label: string,
	channels: string[],
	topics: readonly LiveTopic[],
	data?: LiveUpdateData
): void {
	if (dev) {
		console.log(`[broadcast] ${label}`, { channels, topics, data, at: nowIso() });
	}
	dispatch(channels, createLiveUpdatedMessage(topics, data));
}

export function notifyLiveBoard(): void;
export function notifyLiveBoard<TTopics extends readonly LiveTopic[]>(
	topics: TTopics,
	data?: LiveUpdateData<TTopics[number]>
): void;
export function notifyLiveBoard(
	topics: readonly LiveTopic[] = ALL_LIVE_TOPICS,
	data?: LiveUpdateData
): void {
	emit('notifyLiveBoard', [LIVE_BOARD_CHANNEL], topics, data);
}

export function notifyTie<TTopics extends readonly LiveTopic[]>(
	tieId: string,
	topics: TTopics,
	data?: LiveUpdateData<TTopics[number]>
): void {
	emit('notifyTie', [LIVE_BOARD_CHANNEL, tieChannel(tieId)], topics, data);
}

export function notifyScoreChange<TTopics extends readonly LiveTopic[]>(
	matchId: string,
	topics: TTopics,
	data?: LiveUpdateData<TTopics[number]>
): void {
	emit('notifyScoreChange', [LIVE_BOARD_CHANNEL, matchChannel(matchId)], topics, data);
}

const DISPATCH_MAX_ATTEMPTS = 3;
const DISPATCH_RETRY_DELAY_MS = 150;

async function dispatchWithRetry(
	stub: ReturnType<Env['LIVE_BOARD']['getByName']>,
	channel: string,
	message: LiveMessage
): Promise<void> {
	let lastError: unknown;
	for (let attempt = 1; attempt <= DISPATCH_MAX_ATTEMPTS; attempt++) {
		try {
			const response = await stub.fetch('https://live-board.internal/broadcast', {
				method: 'POST',
				headers: { 'content-type': 'application/json', ...partyRoomHeader(channel) },
				body: JSON.stringify(message)
			});
			if (response.ok) return;
			lastError = new Error(`unexpected status ${response.status}`);
		} catch (err) {
			lastError = err;
		}
		if (attempt < DISPATCH_MAX_ATTEMPTS) {
			await sleep(DISPATCH_RETRY_DELAY_MS * attempt);
		}
	}
	// リトライしても配信できなかった場合、購読者は WS 経由の更新を永久に受け取れない
	// (RealtimeSync のポーリングフォールバックは "接続断" 検知が前提のため効かない)。
	// dev/prod を問わず必ずログに残し、本番では Cloudflare 側のログ監視で検知できるようにする。
	console.error('[broadcast] dispatch failed after retries', {
		channel,
		attempts: DISPATCH_MAX_ATTEMPTS,
		error: errorMessage(lastError, String(lastError)),
		at: nowIso()
	});
}

/**
 * 全体のチャンネル(LIVE_BOARD_CHANNEL)に先に送り、届いてからほかのチャンネルに送る。
 * 全体のチャンネルの DO はキャッシュを持ち、受け取ったときに失効させる。対戦や試合の
 * チャンネルの購読者が先に通知を受けて読み直すと、失効前の古い値を受け取ってしまう。
 */
function dispatch(channels: string[], message: LiveMessage): void {
	try {
		const namespace = env.LIVE_BOARD;
		if (!namespace) {
			if (dev) {
				console.warn('[broadcast] LiveBoard binding not available', {
					channels,
					at: nowIso()
				});
			}
			return;
		}

		const send = (channel: string) =>
			dispatchWithRetry(namespace.getByName(channel), channel, message);
		const others = channels.filter((channel) => channel !== LIVE_BOARD_CHANNEL);
		const first = channels.includes(LIVE_BOARD_CHANNEL)
			? send(LIVE_BOARD_CHANNEL)
			: Promise.resolve();
		waitUntil(first.then(() => Promise.all(others.map(send))).then(() => undefined));
	} catch (err) {
		console.error('[broadcast] dispatch exception', {
			channels,
			error: errorMessage(err, String(err)),
			at: nowIso()
		});
	}
}
