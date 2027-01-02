<script lang="ts">
	import { tableCell, tableHeadCell } from '#lib/components/ui/tableStyles.ts';
	import { errorMessage } from '#lib/utils/errorMessage.ts';
	import { page } from '$app/state';
	import RealtimeSync from '#lib/components/RealtimeSync.svelte';
	import { DragDropProvider, DragOverlay } from '@dnd-kit/svelte';
	import { createSortableHandlers } from '#lib/utils/dndEvents.ts';
	import Card from '#lib/components/ui/Card.svelte';
	import Badge from '#lib/components/ui/Badge.svelte';
	import GroupStandingsTable from '#lib/components/GroupStandingsTable.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import AppButton from '#lib/components/ui/AppButton.svelte';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import { GripVertical } from '@lucide/svelte';
	import SortableTieItem from '#lib/components/SortableTieItem.svelte';
	import { shouldRefreshGroupPage } from '#lib/realtime/updates.ts';
	import type { GroupStanding } from '#lib/server/services/standingService.ts';
	import type { TieSummary } from '#lib/server/repositories/tokyoLeagueRepository.ts';
	import { toast } from 'svelte-sonner';
	import {
		generateRoundRobin,
		getGroupPageData,
		getGroupRealtimeData,
		reorder
	} from './group.remote';
	import GroupTeamsCard from './GroupTeamsCard.svelte';
	import GroupTiebreakerSection from './GroupTiebreakerSection.svelte';
	import ManualRankForm from './ManualRankForm.svelte';

	const groupCode = page.params.groupCode!;
	const groupStaticQuery = getGroupPageData(groupCode);
	const groupPageQuery = getGroupRealtimeData(groupCode);
	const [initialGroupStatic, initialGroupPage] = await Promise.all([
		groupStaticQuery,
		groupPageQuery
	]);
	let groupStatic = $derived(groupStaticQuery.current ?? initialGroupStatic);
	let groupPage = $derived(groupPageQuery.current ?? initialGroupPage);

	// dnd-kit のドラッグ中は onDragOver が配列を差し替えて見た目の並び替えを行う。
	// 書き込み可能な $derived なので、サーバーデータが更新されればそちらに戻る。
	let allTies: TieSummary[] = $derived(groupPage.ties);

	const { onDragStart, onDragOver, onDragEnd } = createSortableHandlers(
		() => allTies,
		(v) => {
			allTies = v;
		},
		async (ids) => {
			// 並び替えた一覧は reorder の応答に載って届く(group.remote.ts)。失敗したら読み直して元の並びに戻す
			try {
				await reorder({ ids });
			} catch (e) {
				toast.error(errorMessage(e, '並び替えに失敗しました'));
				await groupPageQuery.refresh();
			}
		}
	);

	const teamName = (teamId: string | null) =>
		groupStatic.allTeams.find((t) => t.id === teamId)?.name ?? '不明';

	let groupTeamItems = $derived([
		{ value: '', label: '選択' },
		...groupStatic.groupTeams.map((t) => ({ value: t.id, label: t.name }))
	]);

	// Round-robin matrix helpers
	let orderedTeams = $derived(
		groupPage.standings.length > 0
			? groupPage.standings
					.map((r: GroupStanding) => groupStatic.groupTeams.find((t) => t.id === r.teamId))
					.filter((t): t is (typeof groupStatic.groupTeams)[number] => t != null)
			: groupStatic.groupTeams
	);

	async function run(fn: () => Promise<unknown>) {
		try {
			// 変わったデータはコマンドの応答に載って届く(group.remote.ts)
			const result = await fn();
			if (result && typeof result === 'object' && 'message' in result) {
				toast.success(String((result as { message: string }).message));
			}
		} catch (e) {
			toast.error(errorMessage(e, '操作に失敗しました'));
		}
	}
</script>

<svelte:head>
	<title>{groupStatic.groupCode}リーグ | 東大リーグ団体戦</title>
</svelte:head>

{#snippet headerActions()}
	<div class="flex items-center gap-3">
		<RealtimeSync
			topics={['standings', 'schedule']}
			refresh={() => groupPageQuery.refresh()}
			shouldRefresh={(update) =>
				shouldRefreshGroupPage(
					update,
					groupStatic.groupCode,
					groupPage.ties.map((tie: TieSummary) => tie.id)
				)}
		/>
		<AppButton onclick={() => run(() => generateRoundRobin())}>総当たり生成</AppButton>
	</div>
{/snippet}

<PageHeader eyebrow="予選リーグ" title={`${groupStatic.groupCode}リーグ`} actions={headerActions} />

<GroupTeamsCard teams={groupStatic.groupTeams} />

<!-- Standings + round-robin matrix (merged) -->
{#snippet standingsExtraHead()}
	<th class={tableHeadCell({ class: 'w-20' })}>状態</th>
	<th class={tableHeadCell({ class: 'min-w-48' })}>手動順位</th>
{/snippet}

{#snippet standingsExtraCell(row: (typeof groupPage.standings)[number])}
	<td class={tableCell()}>
		{#if row.requiresTiebreaker}
			<Badge tone="warning">再試合必要</Badge>
		{:else if row.manualRank}
			<Badge>手動</Badge>
		{:else}
			<span class="text-xs text-muted-foreground">{row.headToHeadSummary ?? '自動判定'}</span>
		{/if}
	</td>
	<td class={tableCell()}>
		<ManualRankForm teamId={row.teamId} manualRank={row.manualRank ?? row.rank ?? 0} />
	</td>
{/snippet}

<Card class="min-w-0" flush>
	{#snippet header()}
		<h2 class="font-bold">順位表</h2>
	{/snippet}

	<GroupStandingsTable
		standings={groupPage.standings}
		ties={groupPage.ties}
		teams={orderedTeams}
		linkTies={true}
		extraHead={standingsExtraHead}
		extraCell={standingsExtraCell}
	/>
</Card>

<!-- Ties -->
<section class="space-y-3">
	<h2 class="font-bold">総当たり対戦</h2>

	{#if allTies.length === 0}
		<EmptyState message="チームが2つ以上ある場合、総当たり対戦を生成できます。" />
	{:else}
		<DragDropProvider {onDragStart} {onDragOver} {onDragEnd}>
			<div class="space-y-2">
				{#each allTies as tie, index (tie.id)}
					<SortableTieItem {tie} {index} teams={groupStatic.allTeams} updates={[groupPageQuery]} />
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
</section>

<GroupTiebreakerSection
	rankingTiebreakers={groupPage.rankingTiebreakers}
	{groupTeamItems}
	groupTeamPlayers={groupStatic.groupTeamPlayers}
	{teamName}
/>
