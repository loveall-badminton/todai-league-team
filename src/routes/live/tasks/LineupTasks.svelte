<script lang="ts">
	import { resolve } from '$app/paths';
	import { AlarmClock, ArrowRight, CheckCircle2, Clock, ClipboardList } from '@lucide/svelte';
	import AppButton from '#lib/components/ui/AppButton.svelte';
	import AppTabs from '#lib/components/ui/AppTabs.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import IconMeta from '#lib/components/ui/IconMeta.svelte';
	import StatusBadge from '#lib/components/StatusBadge.svelte';
	import LinkCard from '#lib/components/ui/LinkCard.svelte';
	import { tieStatusLabel } from '#lib/domain/tokyoLeagueLabels.ts';
	import { formatDurationMin, formatTimeOfDay } from '#lib/utils/timeOfDay.ts';
	import { cn } from '#lib/utils/cn.ts';
	import type { PageData } from './$types';
	import { splitLineupTies } from './taskLists';

	interface Props {
		ties: PageData['myTies'];
		myTeamId: string;
		/** 締め切りまでの残り分。時刻がなければ null */
		remainingMin: (target: string | null | undefined) => number | null;
	}

	let { ties, myTeamId, remainingMin }: Props = $props();

	let lists = $derived(splitLineupTies(ties));
	let pendingLineups = $derived(lists.pending);
	let submittedLineups = $derived(lists.submitted);
	let otherTies = $derived(lists.other);
	let lineupTab: 'pending' | 'done' = $state('pending');

	/** 締め切りの文字。迫っているときだけ色を付ける */
	function deadlineClass(min: number | null): string {
		if (min === null) return 'text-muted-foreground';
		if (min <= 5) return 'font-bold text-danger';
		if (min <= 30) return 'font-semibold text-warning';
		return 'text-muted-foreground';
	}

	/** 提出したあとの状態。チームから見て、もうすることはない */
	function submittedLabel(status: string): string {
		return status === 'lineup_submitted' ? '提出済み・承認待ち' : tieStatusLabel(status);
	}
</script>

<section class="space-y-3">
	<div class="flex items-center gap-2">
		<ClipboardList class="size-4 text-muted-foreground" />
		<h2 class="text-sm font-semibold text-default">オーダー提出</h2>
	</div>

	<AppTabs
		bind:value={lineupTab}
		items={[
			{ value: 'pending', label: '要対応', count: pendingLineups.length },
			{ value: 'done', label: '終了済み' }
		]}
	/>

	{#if lineupTab === 'pending'}
		{#if pendingLineups.length === 0 && submittedLineups.length === 0}
			<EmptyState message="要対応のオーダーはありません" />
		{:else}
			<div class="space-y-2">
				<!-- Urgent: pending -->
				{#each pendingLineups as tie (tie.id)}
					<!-- 色を使うのは締め切りの表示だけ。未提出であることは「提出する」ボタンで伝わる -->
					<div class="overflow-hidden rounded-element border border-border bg-white">
						<div class="flex items-start justify-between gap-3 px-4 py-3.5">
							<div class="min-w-0 flex-1">
								<span class="text-base font-bold text-zinc-900">{tie.tieCode}</span>
								<p class="mt-0.5 truncate text-sm text-zinc-600">
									{tie.teamAName ?? '未定'} vs {tie.teamBName ?? '未定'}
								</p>
								<div class="mt-1.5 flex flex-wrap items-center gap-3 text-xs">
									{#if tie.scheduledStartAt}
										<IconMeta
											Icon={Clock}
											label="開始"
											value={formatTimeOfDay(tie.scheduledStartAt)}
											class="font-medium text-zinc-500"
											iconClass="size-3 shrink-0"
										/>
									{/if}
									{#if tie.lineupDueAt}
										{const min = $derived(remainingMin(tie.lineupDueAt))}
										<span class={cn('inline-flex items-center gap-1', deadlineClass(min))}>
											<AlarmClock class="size-3.5 shrink-0" />
											{#if min === null}
												期限あり
											{:else if min > 0}
												あと {formatDurationMin(min)}
											{:else}
												期限超過
											{/if}
										</span>
									{/if}
								</div>
							</div>
							<AppButton
								href={resolve('/ties/[tieId]/lineups/[teamId]', {
									tieId: tie.id,
									teamId: myTeamId
								})}
								variant="primary"
								size="sm"
								class="shrink-0"
							>
								提出する
								<ArrowRight class="size-3" />
							</AppButton>
						</div>
					</div>
				{/each}

				<!-- Submitted / playing -->
				{#each submittedLineups as tie (tie.id)}
					<LinkCard
						href={resolve('/ties/[tieId]/lineups/[teamId]', {
							tieId: tie.id,
							teamId: myTeamId
						})}
					>
						<div class="min-w-0 flex-1">
							<div class="flex flex-wrap items-center gap-1.5">
								<span class="text-sm font-semibold text-zinc-800">{tie.tieCode}</span>
								<span class="inline-flex items-center gap-1 text-xs text-muted-foreground">
									<CheckCircle2 class="size-3.5 text-success" aria-hidden="true" />
									{submittedLabel(tie.status)}
								</span>
							</div>
							<p class="mt-0.5 truncate text-sm text-zinc-500">
								{tie.teamAName ?? '未定'} vs {tie.teamBName ?? '未定'}
							</p>
							{#if tie.scheduledStartAt}
								<span class="mt-1 inline-flex items-center gap-1 text-xs text-muted-foreground">
									<Clock class="size-3 shrink-0" />
									{formatTimeOfDay(tie.scheduledStartAt)}
								</span>
							{/if}
						</div>
						<ArrowRight class="size-4 shrink-0 text-muted" />
					</LinkCard>
				{/each}
			</div>
		{/if}
	{:else if otherTies.length === 0}
		<EmptyState message="終了済みのオーダーはありません" />
	{:else}
		<div class="space-y-2">
			{#each otherTies as tie (tie.id)}
				<LinkCard
					href={resolve('/ties/[tieId]/lineups/[teamId]', {
						tieId: tie.id,
						teamId: myTeamId
					})}
				>
					<div class="min-w-0 flex-1">
						<span class="text-sm font-semibold text-zinc-700">{tie.tieCode}</span>
						<p class="mt-0.5 truncate text-sm text-zinc-500">
							{tie.teamAName ?? '未定'} vs {tie.teamBName ?? '未定'}
						</p>
					</div>
					<StatusBadge status={tie.status} class="shrink-0" />
				</LinkCard>
			{/each}
		</div>
	{/if}
</section>
