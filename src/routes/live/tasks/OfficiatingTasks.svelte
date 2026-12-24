<script lang="ts">
	import { resolve } from '$app/paths';
	import { AlarmClock, ArrowRight, Clock, Shield, UserRound } from '@lucide/svelte';
	import AppTabs from '#lib/components/ui/AppTabs.svelte';
	import Badge from '#lib/components/ui/Badge.svelte';
	import Card from '#lib/components/ui/Card.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import IconMeta from '#lib/components/ui/IconMeta.svelte';
	import StatusBadge from '#lib/components/StatusBadge.svelte';
	import { isTerminalRubberStatus } from '#lib/domain/matchStatus.ts';
	import { rubberLabel, rubberStatusLabel } from '#lib/domain/tokyoLeagueLabels.ts';
	import { formatDurationMin } from '#lib/utils/timeOfDay.ts';
	import { cn } from '#lib/utils/cn.ts';
	import type { PageData } from './$types';
	import { splitOfficiatingTies } from './taskLists';

	interface Props {
		ties: PageData['myOfficiatingTies'];
		rubbersByTieId: PageData['publicRubbersByTieId'];
		/** 開始までの残り分。時刻がなければ null */
		remainingMin: (target: string | null | undefined) => number | null;
	}

	let { ties, rubbersByTieId, remainingMin }: Props = $props();

	let lists = $derived(splitOfficiatingTies(ties, rubbersByTieId));
	let activeOfficiatingTies = $derived(lists.active);
	let officiatingTab: 'pending' | 'done' = $state('pending');
	let officiatingTies = $derived(officiatingTab === 'pending' ? lists.active : lists.done);
</script>

<section class="space-y-3">
	<div class="flex items-center gap-2">
		<Shield class="size-4 text-muted-foreground" />
		<h2 class="text-sm font-semibold text-default">審判担当</h2>
	</div>

	<AppTabs
		bind:value={officiatingTab}
		items={[
			{ value: 'pending', label: '要対応', count: activeOfficiatingTies.length },
			{ value: 'done', label: '終了済み' }
		]}
	/>

	{#if officiatingTies.length === 0}
		<EmptyState
			message={officiatingTab === 'pending'
				? '要対応の審判担当はありません'
				: '終了済みの審判担当はありません'}
		/>
	{:else}
		<div class="space-y-3">
			{#each officiatingTies as tie (tie.id)}
				{const rubbers = $derived(rubbersByTieId[tie.id] ?? [])}
				{const playableRubbers = $derived(rubbers.filter((r) => r.matchId))}
				{const hasPlayingRubber = $derived(playableRubbers.some((r) => r.status === 'playing'))}
				{const notStarted = $derived(
					['scheduled', 'lineup_pending', 'lineup_submitted'].includes(tie.status)
				)}
				{const startMin = $derived(notStarted ? remainingMin(tie.scheduledStartAt) : null)}
				<Card class={cn('overflow-hidden', hasPlayingRubber && 'border-emerald-300')} flush>
					<div
						class={cn(
							'border-b border-border-subtle px-4 py-3',
							hasPlayingRubber ? 'bg-emerald-50/60' : 'bg-zinc-50/60'
						)}
					>
						<div class="flex flex-wrap items-center gap-1.5">
							<p class="text-base font-bold text-zinc-900">{tie.tieCode}</p>
							{#if hasPlayingRubber}
								<Badge color="emerald">進行中</Badge>
							{/if}
						</div>
						<div class="mt-0.5 flex flex-wrap items-center gap-3">
							<p class="text-sm text-zinc-500">
								{tie.teamAName ?? '未定'} vs {tie.teamBName ?? '未定'}
							</p>
							{#if tie.scheduledStartAt}
								<span class="inline-flex items-center gap-1 text-xs text-muted-foreground">
									<Clock class="size-3 shrink-0" />
									{tie.scheduledStartAt}
								</span>
							{/if}
							{#if startMin !== null && startMin > 0 && startMin <= 120}
								<span
									class={cn(
										'inline-flex items-center gap-1 text-xs font-bold',
										startMin <= 10 ? 'text-red-700' : 'text-amber-700'
									)}
								>
									<AlarmClock class="size-3.5 shrink-0" />
									開始まであと {formatDurationMin(startMin)}
								</span>
							{/if}
						</div>
					</div>
					<div class="divide-y divide-zinc-50">
						{#if playableRubbers.length === 0}
							<p class="px-4 py-3 text-sm text-muted-foreground">
								試合の準備ができるまでお待ちください
							</p>
						{:else}
							{#each playableRubbers as rubber (rubber.id)}
								{const isPlaying = $derived(rubber.status === 'playing')}
								{const isDone = $derived(isTerminalRubberStatus(rubber.status))}
								<a
									href={resolve('/referee/[matchId]', { matchId: rubber.matchId! })}
									data-sveltekit-preload-data="tap"
									class={cn(
										'flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-zinc-50',
										isPlaying ? 'bg-emerald-50/40' : isDone ? 'bg-zinc-50' : ''
									)}
								>
									<span
										class={cn(
											'shrink-0 text-sm font-semibold',
											isPlaying ? 'text-emerald-700' : isDone ? 'text-zinc-500' : 'text-zinc-600'
										)}
									>
										{rubberLabel(rubber.code)}
									</span>
									{#if isDone && rubber.refereeName}
										<IconMeta
											Icon={UserRound}
											label="審判"
											value={rubber.refereeName}
											class="min-w-0 flex-1 justify-end text-xs text-zinc-500"
											iconClass="size-3 shrink-0"
										/>
									{/if}
									<span class="flex shrink-0 items-center gap-3">
										<StatusBadge status={rubber.status} label={rubberStatusLabel(rubber.status)} />
										{#if !isDone}
											<ArrowRight
												class={cn(
													'size-3.5 shrink-0',
													isPlaying ? 'text-emerald-500' : 'text-muted'
												)}
											/>
										{/if}
									</span>
								</a>
							{/each}
						{/if}
					</div>
				</Card>
			{/each}
		</div>
	{/if}
</section>
