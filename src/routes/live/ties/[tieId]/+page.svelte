<script lang="ts">
	import Skeleton from '#lib/components/ui/Skeleton.svelte';
	import { onDestroy } from 'svelte';
	import { page } from '$app/state';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import RealtimeSync from '#lib/components/RealtimeSync.svelte';
	import LiveTieDetail from './LiveTieDetail.svelte';
	import { hasScoreUpdate, type LiveScoreEvent } from '#lib/realtime/channels.ts';
	import { buildRubberScorePatch } from '#lib/realtime/scorePatch.ts';
	import { isConfirmableMatchStatus } from '#lib/domain/matchStatus.ts';
	import { LiveCollection, LiveEventLog } from '#lib/live/index.ts';
	import type { RealtimeUpdate } from '#lib/realtime/updates.ts';
	import type { RefreshOptions } from '#lib/realtime/queryFlow.ts';
	import {
		getFreshTieDetail,
		getFreshTieProgression,
		getTieDetail,
		getTieProgression
	} from './tie-detail.remote';
	import {
		applyRealtimeProgressionEvent,
		type ProgressionRealtimeState
	} from '../../progressionRealtime';

	// tieId is always present for this route
	const tieId = page.params.tieId!;

	const tieDetailQuery = getTieDetail(tieId);
	let tieDetailData = $derived(await tieDetailQuery);

	// 種目の行。得点はリアルタイムで届いた試合状態を lastSeqNo つきで重ねる
	const rubberRows = new LiveCollection({
		getServerItems: () => tieDetailData?.rubbers ?? [],
		getId: (r) => r.matchId ?? r.id,
		getVersion: (r) => r.lastSeqNo
	});
	let rubbers = $derived(rubberRows.items);

	// 得点推移(グラフ)。開いたときに読み込み、以後は届いたイベントを足していく
	const progression = new LiveEventLog<
		ProgressionRealtimeState,
		{ matchId: string; event: LiveScoreEvent | undefined }
	>({
		source: () => getTieProgression(tieId),
		freshSource: () => getFreshTieProgression(tieId),
		apply: (state, { matchId, event }) => {
			const next = applyRealtimeProgressionEvent(matchId, event, state);
			return next === 'refresh' ? 'gap' : next;
		}
	});
	let expandedRubberId: string | null = $state(null);

	function loadProgression(fresh = false) {
		// 読み込めなくてもグラフが空のままになるだけなので、握りつぶす
		progression.load({ fresh }).catch(() => {});
	}

	async function refreshTieDetail(fresh: boolean) {
		if (fresh) tieDetailQuery.set(await getFreshTieDetail(tieId));
		else await tieDetailQuery.refresh();
		rubberRows.prune();
	}

	function refreshAll({ fresh }: RefreshOptions = { fresh: false }) {
		void refreshTieDetail(fresh);
		if (expandedRubberId !== null) loadProgression(fresh);
	}

	// 試合が終わったら、チームの勝敗などサーバーで決まる値を少しあとで取り直す
	let reconcileTimer: ReturnType<typeof setTimeout> | null = null;
	function scheduleReconcile() {
		reconcileTimer ??= setTimeout(() => {
			reconcileTimer = null;
			refreshAll();
		}, 11000);
	}
	onDestroy(() => {
		if (reconcileTimer !== null) clearTimeout(reconcileTimer);
	});

	function applyUpdate(update: RealtimeUpdate): 'applied' | 'refresh' | 'ignore' {
		if (!update.data || !hasScoreUpdate(update.data)) {
			if (update.topics.includes('schedule') && update.data?.schedule?.tieIds?.includes(tieId)) {
				return 'refresh';
			}
			return 'ignore';
		}
		const { state, event } = update.data.score;
		if (rubberRows.apply(state.matchId, buildRubberScorePatch(state)) === 'ignore') {
			return 'ignore';
		}
		if (progression.push({ matchId: state.matchId, event }) === 'gap') {
			// 開いていなければ持っておく意味がない。次に開いたときに読み込み直す
			// 飛びは持っている値が古かったということなので、エッジを通さずに読み直す
			if (expandedRubberId === null) progression.reset();
			else loadProgression(true);
		}
		if (isConfirmableMatchStatus(state.status)) scheduleReconcile();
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

<PageHeader title="試合詳細" titleHidden actions={headerActions} />

{#if tieDetailData == null}
	<div class="space-y-4" role="status" aria-label="読み込み中">
		<Skeleton shape="block" class="h-28 rounded-container" />
		<Skeleton shape="block" class="h-48 rounded-container" />
	</div>
{:else}
	<LiveTieDetail
		tie={tieDetailData.tie}
		{rubbers}
		progressionQuery={progression}
		bind:expandedRubberId
		onExpand={() => loadProgression()}
	/>
{/if}
