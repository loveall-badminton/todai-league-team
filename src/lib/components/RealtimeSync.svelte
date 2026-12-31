<script module lang="ts">
	import { defineMachine } from '#lib/stateMachine/machine.ts';

	/** off: 自動更新を切った / connecting: つなぎに行っている / live: WebSocket で受け取っている / polling: つながらないので定期的に取り直している(5 秒つながらなかったら) */
	export type RealtimeSyncStatus = 'off' | 'connecting' | 'live' | 'polling';
	type RealtimeSyncEvent = 'enable' | 'disable' | 'open' | 'lose' | 'fallback';

	const realtimeSyncMachine = defineMachine<RealtimeSyncStatus, RealtimeSyncEvent>('realtimeSync', {
		off: { enable: 'connecting' },
		connecting: { open: 'live', lose: 'connecting', fallback: 'polling', disable: 'off' },
		live: { open: 'live', lose: 'connecting', disable: 'off' },
		polling: { open: 'live', lose: 'polling', disable: 'off' }
	});
</script>

<script lang="ts" generics="TTopic extends LiveTopic">
	import { onDocumentVisibilityChange } from '#lib/utils/documentVisibility.svelte.ts';
	import { dev } from '$app/env';
	import { onMount } from 'svelte';
	import { LoaderCircle, RefreshCw } from '@lucide/svelte';
	import { cn } from '#lib/utils/cn.ts';
	import { MachineState } from '#lib/stateMachine/machineState.svelte.ts';
	import {
		LIVE_BOARD_CHANNEL,
		filterSubscribedTopics,
		isLiveUpdatedMessage,
		isResyncFailedMessage,
		type LiveTopic,
		type LiveUpdateData
	} from '#lib/realtime/channels.ts';
	import type { LiveChannel } from '#lib/realtime/liveChannel.svelte.ts';
	import { subscribeSharedLiveChannel } from '#lib/realtime/sharedLiveChannel.ts';
	import { getRealtimeConnectionManager } from '#lib/realtime/realtimeConnectionContext.ts';
	import type { RealtimeUpdate } from '#lib/realtime/updates.ts';
	import { computePollDelay } from '#lib/realtime/polling.ts';
	import {
		createRealtimeQueryFlow,
		type RealtimeApplyResult,
		type RefreshOptions
	} from '#lib/realtime/queryFlow.ts';

	interface Props {
		/** 購読トピック。ここで指定した型がコールバックの update に伝播する */
		topics: readonly TTopic[];
		/**
		 * 標準フロー: refresh を渡すと queryFlow(差分適用 → だめなら
		 * デバウンス付き refresh)をコンポーネント内部で構築する。
		 * fresh のときは取りこぼしを取り返す取り直しなので、エッジキャッシュを通さずに読む。
		 */
		refresh?: (options: RefreshOptions) => unknown | Promise<unknown>;
		applyUpdate?: (update: RealtimeUpdate<TTopic>) => RealtimeApplyResult;
		shouldRefresh?: (update: RealtimeUpdate<TTopic>) => boolean;
		debounceMs?: number;
		/** 複数クエリを個別に制御したいページ向けの低レベルフック */
		onUpdate?: (update: RealtimeUpdate<TTopic>) => void | Promise<void>;
		pollInterval?: number;
		channel?: string;
	}

	let {
		topics,
		refresh,
		applyUpdate,
		shouldRefresh,
		debounceMs,
		onUpdate,
		pollInterval = 10000,
		channel = LIVE_BOARD_CHANNEL
	}: Props = $props();

	const queryFlow = $derived(
		refresh ? createRealtimeQueryFlow({ refresh, applyUpdate, shouldRefresh, debounceMs }) : null
	);

	async function handleUpdate(update: RealtimeUpdate<TTopic>) {
		await Promise.all([onUpdate?.(update), queryFlow?.(update)]);
	}

	let liveChannel: LiveChannel | null = null;
	const realtimeConnectionManager = getRealtimeConnectionManager();

	// つながっていないあいだ(connecting / polling)だけ、ジッター付きで取り直す。
	// 5 秒つながらなければ、表示を「定期更新中」にする
	const FALLBACK_AFTER_MS = 5000;
	let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
	let pollTimer: ReturnType<typeof setTimeout> | null = null;
	let polling = false;

	function startWaiting() {
		if (fallbackTimer === null) {
			fallbackTimer = setTimeout(() => {
				fallbackTimer = null;
				sync.send('fallback');
			}, FALLBACK_AFTER_MS);
		}
		if (polling) return;
		polling = true;
		const scheduleNextPoll = () => {
			pollTimer = setTimeout(async () => {
				if (!polling) return;
				await handleUpdate({ topics: [...topics], source: 'poll', channel });
				if (polling) scheduleNextPoll();
			}, computePollDelay(pollInterval));
		};
		scheduleNextPoll();
	}

	function stopWaiting() {
		polling = false;
		if (fallbackTimer !== null) clearTimeout(fallbackTimer);
		if (pollTimer !== null) clearTimeout(pollTimer);
		fallbackTimer = null;
		pollTimer = null;
	}

	// 開いたときは connecting から始める(ページを読んでから購読を始めるまでの更新は届かない)
	const sync = new MachineState(realtimeSyncMachine, 'connecting', {
		onTransition(to, from) {
			if (to === 'connecting' && from !== 'connecting') startWaiting();
			if (to === 'live' || to === 'off') stopWaiting();
			// つながった時点で一度だけ取り直す。最初の接続までの更新と、
			// 切れていた・自動更新を切っていたあいだの更新は届いていないかもしれない
			if (to === 'live' && from !== 'live') {
				void handleUpdate({ topics: [...topics], source: 'poll', fresh: true, channel });
			}
		}
	});
	let enabled = $derived(!sync.is('off'));
	let statusTone = $derived(sync.current);

	const statusLabels: Record<RealtimeSyncStatus, string> = {
		off: '自動更新オフ',
		connecting: '接続中',
		live: 'ライブ更新',
		polling: '定期更新中'
	};
	let statusLabel = $derived(statusLabels[statusTone]);

	const statusToneClasses: Record<RealtimeSyncStatus, string> = {
		off: 'border-border bg-surface text-muted hover:bg-zinc-50',
		connecting: 'border-border bg-surface text-muted-emphasis',
		live: 'border-success-border bg-success-bg text-success hover:bg-success-soft',
		polling: 'border-warning-border bg-warning-bg text-warning hover:bg-warning-soft'
	};

	function setAutoUpdateEnabled(next: boolean) {
		if (next) {
			sync.send('enable');
			startChannel();
		} else {
			sync.send('disable');
			liveChannel?.close();
			liveChannel = null;
		}
	}

	function startChannel() {
		if (!enabled || dev) return;
		liveChannel?.close();
		const subscribe = realtimeConnectionManager?.subscribe ?? subscribeSharedLiveChannel;
		liveChannel = subscribe({
			channel,
			onStatusChange: (status) => {
				sync.send(status === 'open' ? 'open' : 'lose');
			},
			onMessage: (message) => {
				if (isResyncFailedMessage(message)) {
					// 切断中に取りこぼした updated を DO のバッファから再送できなかった
					// (欠落が確定した)ため、フル refresh で確実に復旧する。
					void handleUpdate({ topics: [...topics], source: 'poll', fresh: true, channel });
					return;
				}
				if (!isLiveUpdatedMessage(message)) return;
				const matched = filterSubscribedTopics(message.topics, topics);
				if (matched.length === 0) return;
				void handleUpdate({
					topics: matched,
					// 全トピックの Partial は購読トピックの Partial として常に安全
					data: message.data as LiveUpdateData<TTopic>,
					source: 'live',
					channel,
					at: message.at
				});
			}
		});
	}

	// バックグラウンド中は WS が凍結され、close イベントなしに実質切断されている
	// ことがある(特に iOS)。一定時間隠れていた後に復帰したら、接続状態に
	// かかわらず一度だけ catch-up refresh して取りこぼしを回収する。
	const CATCH_UP_AFTER_HIDDEN_MS = 30_000;
	let hiddenAt: number | null = null;

	function onVisibilityChange(visible: boolean) {
		if (!visible) {
			hiddenAt = Date.now();
			return;
		}
		const hiddenMs = hiddenAt === null ? 0 : Date.now() - hiddenAt;
		hiddenAt = null;
		if (!enabled || hiddenMs < CATCH_UP_AFTER_HIDDEN_MS) return;
		void handleUpdate({ topics: [...topics], source: 'poll', fresh: true, channel });
	}

	onMount(() => {
		// 初めの状態(connecting)には移ってきていないので、待つ処理はここで始める
		if (sync.is('connecting')) startWaiting();
		startChannel();
		const stopWatchingVisibility = onDocumentVisibilityChange(onVisibilityChange);
		return () => {
			stopWatchingVisibility();
			stopWaiting();
			liveChannel?.close();
			liveChannel = null;
		};
	});
</script>

<button
	type="button"
	role="switch"
	aria-checked={enabled}
	onclick={() => setAutoUpdateEnabled(!enabled)}
	class={cn(
		'inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-normal transition-colors',
		statusToneClasses[statusTone]
	)}
>
	{#if statusTone === 'connecting'}
		<LoaderCircle class="size-3.5 shrink-0 motion-safe:animate-spin" aria-hidden="true" />
	{:else if statusTone === 'polling'}
		<RefreshCw class="size-3.5 shrink-0" aria-hidden="true" />
	{:else}
		<span
			class={cn(
				'size-2 shrink-0 rounded-full',
				statusTone === 'live' ? 'bg-success-solid' : 'bg-zinc-300'
			)}
			aria-hidden="true"
		></span>
	{/if}
	{statusLabel}
</button>
