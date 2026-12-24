<script lang="ts">
	import { resolve } from '$app/paths';
	import { phaseLabel } from '#lib/domain/tokyoLeagueLabels.ts';
	import AppButton from '#lib/components/ui/AppButton.svelte';
	import Badge from '#lib/components/ui/Badge.svelte';
	import Card from '#lib/components/ui/Card.svelte';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import StatusBadge from '#lib/components/StatusBadge.svelte';
	import { ArrowRight, CircleAlert, Settings } from '@lucide/svelte';
	import RealtimeSync from '#lib/components/RealtimeSync.svelte';
	import { shouldRefreshOnScheduleOrTerminalScore } from '#lib/realtime/updates.ts';
	import { getDashboardTies } from './dashboard.remote';
	import { actionReason } from './dashboardTies';

	const dashboardQuery = getDashboardTies();
	let { needsAction, playing, upcoming } = $derived(await dashboardQuery);
</script>

<svelte:head>
	<title>東大リーグ団体戦</title>
</svelte:head>

{#snippet headerActions()}
	<div class="flex items-center gap-3">
		<RealtimeSync
			topics={['score', 'schedule']}
			refresh={() => dashboardQuery.refresh()}
			shouldRefresh={(update) => shouldRefreshOnScheduleOrTerminalScore(update)}
		/>

		<AppButton variant="secondary" href={resolve('settings')}
			><Settings class="h-4 w-4" /> 設定</AppButton
		>
	</div>
{/snippet}

<PageHeader title="運営ホーム" actions={headerActions} />

<!-- 運営が対応しないと進まない対戦。対戦管理の「要対応」と同じもの -->
{#if needsAction.length > 0}
	<Card class="border-amber-200 bg-amber-50/60">
		<div class="mb-3 flex items-center justify-between">
			<h2 class="flex items-center gap-1.5 text-base font-semibold text-amber-900">
				<CircleAlert class="size-4" aria-hidden="true" />
				要対応
			</h2>
			<Badge tone="warning">{needsAction.length}</Badge>
		</div>
		<div class="grid gap-2 lg:grid-cols-2">
			{#each needsAction as tie (tie.id)}
				<a
					href={resolve('/ties/[tieId]', { tieId: tie.id })}
					data-sveltekit-preload-data="tap"
					class="flex items-center justify-between gap-3 rounded-element border border-amber-200 bg-white p-3 transition-colors hover:border-amber-400"
				>
					<div class="min-w-0">
						<p class="text-sm font-semibold text-default">{tie.tieCode}</p>
						<p class="truncate text-xs text-muted-foreground">
							{tie.teamAName ?? '未定'} vs {tie.teamBName ?? '未定'}
						</p>
					</div>
					<span class="flex shrink-0 items-center gap-1 text-xs font-medium text-amber-800">
						{actionReason(tie.status)}
						<ArrowRight class="size-3.5" aria-hidden="true" />
					</span>
				</a>
			{/each}
		</div>
	</Card>
{/if}

<!-- Playing ties -->
<Card>
	<div class="mb-3 flex items-center justify-between">
		<h2 class="text-base font-semibold text-default">進行中の対戦</h2>
		<Badge tone="success">{playing.length}</Badge>
	</div>
	<div class="grid gap-2 lg:grid-cols-2">
		{#each playing as tie (tie.id)}
			<a
				href={resolve('/ties/[tieId]', { tieId: tie.id })}
				data-sveltekit-preload-data="tap"
				class="flex items-center justify-between rounded-element border border-border p-3 transition-colors hover:border-zinc-400 hover:bg-zinc-50"
			>
				<div class="min-w-0">
					<p class="text-sm font-semibold text-default">{tie.tieCode}</p>
					<p class="truncate text-xs text-muted-foreground">
						{tie.teamAName ?? '未定'} vs {tie.teamBName ?? '未定'}
					</p>
				</div>
				<StatusBadge status={tie.status} />
			</a>
		{:else}
			<div class="rounded-element border border-dashed border-border p-6 text-center lg:col-span-2">
				<p class="text-sm text-muted">進行中の対戦はありません</p>
			</div>
		{/each}
	</div>
</Card>

<!-- まだ始まっていない対戦(表示順の先頭から) -->
<Card flush>
	{#snippet header()}
		<h2 class="text-base font-semibold text-default">これからの対戦</h2>

		<a href={resolve('ties')} class="text-xs font-medium text-muted-foreground hover:text-default"
			>すべて見る <ArrowRight class="inline size-3" /></a
		>
	{/snippet}
	<div class="divide-y divide-zinc-100">
		{#each upcoming as tie (tie.id)}
			<a
				href={resolve('/ties/[tieId]', { tieId: tie.id })}
				data-sveltekit-preload-data="tap"
				class="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-zinc-50"
			>
				<div class="w-16 flex-none">
					<span class="text-sm font-semibold text-default">{tie.tieCode}</span>
				</div>
				<div class="min-w-0 flex-1">
					<p class="truncate text-sm text-zinc-700">
						{tie.teamAName ?? '未定'} <span class="text-muted">vs</span>
						{tie.teamBName ?? '未定'}
					</p>
					<p class="text-xs text-muted">
						{phaseLabel(tie.phase)}{tie.scheduledStartAt ? ` · ${tie.scheduledStartAt}` : ''}
					</p>
				</div>
				<StatusBadge status={tie.status} />
			</a>
		{:else}
			<div class="px-4 py-8 text-center">
				<p class="text-sm text-muted">これからの対戦はありません</p>
			</div>
		{/each}
	</div>
</Card>
