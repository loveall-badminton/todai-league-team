<script lang="ts">
	import { errorMessage } from '#lib/utils/errorMessage.ts';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import RealtimeSync from '#lib/components/RealtimeSync.svelte';
	import { DragDropProvider, DragOverlay } from '@dnd-kit/svelte';
	import { createSortableHandlers } from '#lib/utils/dndEvents.ts';
	import { GripVertical, Plus } from '@lucide/svelte';
	import AppTabs from '#lib/components/ui/AppTabs.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import AppButton from '#lib/components/ui/AppButton.svelte';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import SortableTieItem from '#lib/components/SortableTieItem.svelte';
	import { shouldRefreshOnScheduleOrTerminalScore } from '#lib/realtime/updates.ts';
	import { parseSearchParams, updateUrlSearchParams } from '#lib/utils/searchParams.ts';
	import { getTiesData, getTiesPageData, reorder } from './ties.remote';
	import { tieMatchesFilter, VALID_TIE_FILTERS, type TieFilter } from './tieFilter';
	import * as v from 'valibot';
	import { tieStatusLabel } from '#lib/domain/tokyoLeagueLabels.ts';
	import { toast } from 'svelte-sonner';
	import TieCreateDialog from './TieCreateDialog.svelte';
	import type { TieSummary } from '#lib/server/repositories/tokyoLeagueRepository.ts';

	const tiesQuery = getTiesData();
	const tiesPageQuery = getTiesPageData();
	const [initialTiesPage, initialTiesData] = await Promise.all([tiesPageQuery, tiesQuery]);
	let tiesPage = $derived(tiesPageQuery.current ?? initialTiesPage);
	let tiesData = $derived(tiesQuery.current ?? initialTiesData);

	const tiesSearchParamsSchema = v.object({
		filter: v.optional(v.picklist(VALID_TIE_FILTERS), 'all')
	});

	let dialogOpen = $state(false);

	// dnd-kit のドラッグ中は onDragOver が配列を差し替えて見た目の並び替えを行う。
	// 書き込み可能な $derived なので、サーバーデータが更新されればそちらに戻る。
	let allTies: TieSummary[] = $derived(tiesData.ties);
	let hasActive = $derived(tiesData.ties.some((t) => t.status === 'playing'));

	let filter = $derived.by<TieFilter>(() => {
		return parseSearchParams(page.url.searchParams, tiesSearchParamsSchema, { filter: 'all' })
			.filter;
	});

	function setFilter(value: string) {
		const url = updateUrlSearchParams(
			page.url,
			tiesSearchParamsSchema,
			{ filter: value },
			{ omit: (key, searchValue) => key === 'filter' && searchValue === 'all' }
		);
		if (!url) return;

		// eslint-disable-next-line svelte/no-navigation-without-resolve
		goto(resolve('ties') + url.search, { replace: true, reset: false });
	}

	const filters: { id: TieFilter; label: string }[] = [
		{ id: 'all', label: 'すべて' },
		{ id: 'group_a', label: 'Aリーグ' },
		{ id: 'group_b', label: 'Bリーグ' },
		{ id: 'finals', label: '決勝トーナメント' },
		{ id: 'lineup_pending', label: tieStatusLabel('lineup_pending') },
		{ id: 'lineup_submitted', label: tieStatusLabel('lineup_submitted') },
		{ id: 'playing', label: tieStatusLabel('playing') },
		{ id: 'finished', label: tieStatusLabel('finished') },
		{ id: 'schedule_changed', label: 'スケジュール変更' }
	];

	let filteredTies = $derived(allTies.filter((t) => tieMatchesFilter(t, filter)));

	// 運営がいま対応すべき対戦のサマリー。クリックで該当フィルターへ移動する。
	let actionItems = $derived(
		(
			[
				{ id: 'lineup_submitted', label: tieStatusLabel('lineup_submitted') },
				{ id: 'finished', label: tieStatusLabel('finished') }
			] as const
		)
			.map((item) => ({
				...item,
				count: allTies.filter((t) => t.status === item.id).length
			}))
			.filter((item) => item.count > 0)
	);

	let tabItems = $derived(
		filters.map((f) => ({
			value: f.id,
			label: f.label,
			count:
				f.id === 'all'
					? tiesData.ties.length
					: tiesData.ties.filter((t) => tieMatchesFilter(t, f.id)).length
		}))
	);

	const { onDragStart, onDragOver, onDragEnd } = createSortableHandlers(
		() => allTies,
		(v) => {
			allTies = v;
		},
		async (ids) => {
			try {
				await reorder({ ids });
			} catch (e) {
				toast.error(errorMessage(e, '並び替えに失敗しました'));
			} finally {
				await tiesQuery.refresh();
			}
		}
	);
</script>

<svelte:head>
	<title>対戦管理 | 東大リーグ団体戦</title>
</svelte:head>

{#snippet headerActions()}
	<div class="flex items-center gap-3">
		{#if hasActive}
			<RealtimeSync
				topics={['score', 'schedule']}
				refresh={() => tiesQuery.refresh()}
				shouldRefresh={(update) => shouldRefreshOnScheduleOrTerminalScore(update)}
				pollInterval={12000}
			/>
		{/if}

		<AppButton type="button" onclick={() => (dialogOpen = true)}
			><Plus class="size-4" /> 新規作成</AppButton
		>
	</div>
{/snippet}

<PageHeader title="対戦管理" actions={headerActions} />

{#if dialogOpen}
	<TieCreateDialog bind:open={dialogOpen} data={tiesPage} />
{/if}

{#if actionItems.length > 0}
	<div
		class="flex flex-wrap items-center gap-2 rounded-element border border-warning-border bg-warning-bg/70 px-4 py-2.5"
	>
		<span class="text-xs font-bold text-warning">要対応</span>
		{#each actionItems as item (item.id)}
			<button
				type="button"
				class="inline-flex items-center gap-1 rounded-full border border-warning-border bg-surface px-2.5 py-0.5 text-xs font-normal text-warning transition-colors hover:bg-warning-soft"
				onclick={() => setFilter(item.id)}
			>
				{item.label}
				<span class="font-bold">{item.count}件</span>
			</button>
		{/each}
	</div>
{/if}

<AppTabs value={filter} items={tabItems} onValueChange={setFilter} />

<!-- Ties list -->
{#if filteredTies.length === 0}
	<EmptyState
		message={filter === 'all'
			? '対戦はまだありません。予選リーグで総当たり生成するか、「新規作成」から追加します。'
			: 'このフィルターに該当する対戦はありません。'}
	/>
{:else}
	<DragDropProvider {onDragStart} {onDragOver} {onDragEnd}>
		<div class="space-y-1.5">
			{#each filteredTies as tie, index (tie.id)}
				<SortableTieItem {tie} {index} sortable={filter === 'all'} teams={tiesPage.teams} />
			{/each}
		</div>
		<DragOverlay dropAnimation={null}>
			{#snippet children(draggable)}
				{const tie = $derived(allTies.find((t) => t.id === String(draggable.id)))}
				{#if tie}
					<div
						class="overflow-hidden rounded-element border border-border bg-surface opacity-95 shadow-xl"
					>
						<div class="flex items-stretch">
							<div
								class="flex shrink-0 cursor-grabbing items-center border-r border-border-subtle px-3 text-muted"
							>
								<GripVertical class="h-4 w-4" />
							</div>
							<div class="flex flex-1 items-center px-4 py-3">
								<div class="flex min-w-0 flex-col gap-0.5">
									<span class="font-bold text-default">{tie.tieCode}</span>
									<p class="truncate text-sm text-muted-emphasis">
										{tie.teamAName ?? '未定'} <span class="text-muted">vs</span>
										{tie.teamBName ?? '未定'}
									</p>
								</div>
							</div>
						</div>
					</div>
				{/if}
			{/snippet}
		</DragOverlay>
	</DragDropProvider>
{/if}
