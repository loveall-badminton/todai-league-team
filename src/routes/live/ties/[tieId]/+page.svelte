<script lang="ts">
	import { onDestroy } from 'svelte';
	import { page } from '$app/state';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import RealtimeSync from '#lib/components/RealtimeSync.svelte';
	import LiveTieDetail from './LiveTieDetail.svelte';
	import { hasScoreUpdate } from '#lib/realtime/channels.ts';
	import { buildRubberScorePatch } from '#lib/realtime/scorePatch.ts';
	import { isConfirmableMatchStatus } from '#lib/domain/matchStatus.ts';
	import { PatchCollection } from '#lib/optimistic/index.ts';
	import type { RealtimeUpdate } from '#lib/realtime/updates.ts';
	import { getTieDetail, getTieProgression } from './tie-detail.remote';
	import {
		applyRealtimeProgressionEvent,
		replayProgressionEvents,
		type PendingProgressionEvent,
		type ProgressionRealtimeState
	} from '../../progressionRealtime';

	// tieId is always present for this route
	const tieId = page.params.tieId!;

	const tieDetailQuery = getTieDetail(tieId);
	let tieDetailData = $derived(await tieDetailQuery);

	const scorePatches = new PatchCollection({
		getServerItems: () => tieDetailData?.rubbers ?? [],
		getId: (r) => r.matchId ?? r.id,
		reconcileDelayMs: 11000,
		onReconcile: () => {
			void refreshTieDetail();
			if (expandedRubberId !== null) void loadProgression();
		}
	});
	let rubbers = $derived(scorePatches.items);

	let progression: { current: ProgressionRealtimeState | null } = $state({ current: null });
	let expandedRubberId: string | null = $state(null);

	// 得点推移のクエリは 1 つのプロキシを持ち続け、毎回 refresh() で取り直す。
	// `await getTieProgression(tieId)` を呼ぶたびに作ると、前のプロキシが GC されるまで
	// SvelteKit のキャッシュが前回の結果を返し、リクエスト自体が飛ばない。古い推移で
	// 上書きされたうえ、以後のイベントは連番が飛んだ扱いになって、グラフだけ止まっていた。
	let progressionSource: ReturnType<typeof getTieProgression> | undefined;
	let progressionLoadSeq = 0;
	// 読み込み中だけ配列。その間に届いたイベントを読み込み結果に重ね直すために貯める
	let pendingProgressionEvents: PendingProgressionEvent[] | null = null;

	async function loadProgression(isRetry = false) {
		const seq = ++progressionLoadSeq;
		pendingProgressionEvents ??= [];
		let data: ProgressionRealtimeState | undefined;
		try {
			progressionSource ??= getTieProgression(tieId);
			await progressionSource.refresh();
			data = progressionSource.current;
		} catch {
			// non-critical — chart just shows skeleton/no-data
			if (seq === progressionLoadSeq) pendingProgressionEvents = null;
			return;
		}
		// あとから始めた読み込みがあれば、そちらに任せる
		if (seq !== progressionLoadSeq) return;
		const pending = pendingProgressionEvents ?? [];
		pendingProgressionEvents = null;
		if (!data) return;
		const { state, needsRefresh } = replayProgressionEvents(data, pending);
		progression = { current: state };
		if (needsRefresh && !isRetry) void loadProgression(true);
	}

	function handleExpand() {
		void loadProgression();
	}

	function applyProgressionEvent(
		matchId: string,
		scoreEvent?: import('#lib/realtime/channels.ts').LiveScoreEvent
	): 'applied' | 'refresh' | 'ignore' {
		pendingProgressionEvents?.push({ matchId, event: scoreEvent });
		const prog = progression.current;
		if (!prog) return 'ignore';
		const next = applyRealtimeProgressionEvent(matchId, scoreEvent, prog);
		if (next === null) return 'ignore';
		if (next === 'refresh') {
			// 読み込み中なら、その結果に貯めたイベントを重ねるので取り直さない
			if (pendingProgressionEvents) return 'ignore';
			// 閉じている間は持っておく意味がない。次に開いたときに読み込み直す
			if (expandedRubberId === null) {
				progression = { current: null };
				return 'ignore';
			}
			return 'refresh';
		}
		progression = { current: next };
		return 'applied';
	}

	async function refreshTieDetail() {
		const snapshot = scorePatches.snapshot();
		await tieDetailQuery.refresh();
		scorePatches.invalidateStale(snapshot);
	}

	onDestroy(() => scorePatches.destroy());

	function refreshAll() {
		void refreshTieDetail();
		if (expandedRubberId !== null) void loadProgression();
	}

	function applyUpdate(update: RealtimeUpdate): 'applied' | 'refresh' | 'ignore' {
		if (update.source === 'poll') return 'refresh';
		if (!update.data || !hasScoreUpdate(update.data)) {
			if (update.topics.includes('schedule') && update.data?.schedule?.tieIds?.includes(tieId)) {
				return 'refresh';
			}
			return 'ignore';
		}
		const state = update.data.score.state;
		const rubber = rubbers.find((r) => r.matchId === state.matchId);
		if (!rubber) return 'ignore';
		const currentSeqNo = scorePatches.get(state.matchId)?.lastSeqNo ?? rubber.lastSeqNo ?? 0;
		if (state.lastSeqNo < currentSeqNo) {
			return 'ignore';
		}
		scorePatches.apply(state.matchId, buildRubberScorePatch(state));
		const progResult = applyProgressionEvent(state.matchId, update.data.score.event);
		if (progResult === 'refresh') return 'refresh';
		if (isConfirmableMatchStatus(state.status)) {
			scorePatches.scheduleReconcile();
		}
		return 'applied';
	}

	let pageTitle = $derived(
		tieDetailData
			? `${tieDetailData.tie.teamAName ?? '?'} vs ${tieDetailData.tie.teamBName ?? '?'} | 東大リーグ`
			: '試合詳細 | 東大リーグ団体戦'
	);
</script>

<svelte:head>
	<title>{pageTitle}</title>
</svelte:head>

{#snippet headerActions()}
	<RealtimeSync
		topics={['score', 'schedule'] as const}
		refresh={refreshAll}
		{applyUpdate}
		pollInterval={15000}
	/>
{/snippet}

<PageHeader title="試合詳細" actions={headerActions} />

{#if tieDetailData == null}
	<div class="space-y-4">
		<div class="h-28 animate-pulse rounded-2xl bg-zinc-200"></div>
		<div class="h-48 animate-pulse rounded-2xl bg-zinc-200"></div>
	</div>
{:else}
	<LiveTieDetail
		tie={tieDetailData.tie}
		{rubbers}
		progressionQuery={progression}
		bind:expandedRubberId
		onExpand={handleExpand}
	/>
{/if}
