<script lang="ts">
	import { resolve } from '$app/paths';
	import { AlarmClock, ArrowRight, Clock, Shield, UserRound } from '@lucide/svelte';
	import AppTabs from '#lib/components/ui/AppTabs.svelte';
	import Card from '#lib/components/ui/Card.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import IconMeta from '#lib/components/ui/IconMeta.svelte';
	import StatusBadge from '#lib/components/StatusBadge.svelte';
	import { isTerminalRubberStatus } from '#lib/domain/matchStatus.ts';
	import {
		rubberLabel,
		rubberShortLabel,
		rubberStatusLabel
	} from '#lib/domain/tokyoLeagueLabels.ts';
	import { formatDurationMin, formatTimeOfDay } from '#lib/utils/timeOfDay.ts';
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

	function playableRubbersOf(tieId: string) {
		return (rubbersByTieId[tieId] ?? []).filter((r) => r.matchId);
	}
	// 審判画面を開ける対戦はカードで、まだ種目のない対戦は「このあとの担当」に 1 行ずつまとめる
	let readyTies = $derived(officiatingTies.filter((t) => playableRubbersOf(t.id).length > 0));
	let laterTies = $derived(officiatingTies.filter((t) => playableRubbersOf(t.id).length === 0));

	function startsSoon(min: number | null): min is number {
		return min !== null && min > 0 && min <= 120;
	}
</script>

<section class="space-y-3">
	<div class="flex items-center gap-2">
		<Shield class="size-4 text-muted-foreground" />
		<h2 class="text-sm font-bold text-default">審判担当</h2>
	</div>

	<AppTabs
		bind:value={officiatingTab}
		items={[
			{ value: 'pending', label: '要対応', count: activeOfficiatingTies.length },
			{ value: 'done', label: '終了済み' }
		]}
	/>

	{#snippet startCountdown(startMin: number)}
		<span
			class={cn(
				'inline-flex shrink-0 items-center gap-1 text-xs font-bold',
				startMin <= 10 ? 'text-danger' : 'text-warning'
			)}
		>
			<AlarmClock class="size-3.5 shrink-0" />
			あと {formatDurationMin(startMin)}
		</span>
	{/snippet}

	{#if officiatingTies.length === 0}
		<EmptyState
			message={officiatingTab === 'pending'
				? '要対応の審判担当はありません'
				: '終了済みの審判担当はありません'}
		/>
	{:else}
		<div class="space-y-3">
			{#each readyTies as tie (tie.id)}
				{const playableRubbers = $derived(playableRubbersOf(tie.id))}
				{const hasPlayingRubber = $derived(playableRubbers.some((r) => r.status === 'playing'))}
				{const notStarted = $derived(
					['scheduled', 'lineup_pending', 'lineup_submitted'].includes(tie.status)
				)}
				{const startMin = $derived(notStarted ? remainingMin(tie.scheduledStartAt) : null)}
				<!-- 進行中は緑の「進行中」バッジだけで示し、背景には色を付けない -->
				<Card class="overflow-hidden" flush>
					<div class="border-b border-border-subtle bg-zinc-50/60 px-4 py-3">
						<div class="flex flex-wrap items-center gap-1.5">
							<p class="text-base font-bold text-zinc-900">{tie.tieCode}</p>
							{#if hasPlayingRubber}
								<StatusBadge status="playing" />
							{/if}
						</div>
						<div class="mt-0.5 flex flex-wrap items-center gap-3">
							<p class="text-sm text-zinc-500">
								{tie.teamAName ?? '未定'} vs {tie.teamBName ?? '未定'}
							</p>
							{#if tie.scheduledStartAt}
								<span class="inline-flex items-center gap-1 text-xs text-muted-foreground">
									<Clock class="size-3 shrink-0" />
									{formatTimeOfDay(tie.scheduledStartAt)}
								</span>
							{/if}
							{#if startsSoon(startMin)}
								{@render startCountdown(startMin)}
							{/if}
						</div>
					</div>
					<div class="divide-y divide-zinc-50">
						{#each playableRubbers as rubber (rubber.id)}
							{const isDone = $derived(isTerminalRubberStatus(rubber.status))}
							<a
								href={resolve('/referee/[matchId]', { matchId: rubber.matchId! })}
								data-sveltekit-preload-data="tap"
								class={cn(
									'flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-zinc-50',
									isDone && 'bg-zinc-50'
								)}
							>
								<span
									class={cn(
										'shrink-0 text-sm font-bold',
										isDone ? 'text-zinc-500' : 'text-zinc-700'
									)}
								>
									<!-- スマートフォンでは WD・MD3 のような短い表記にする -->
									<span class="sm:hidden">{rubberShortLabel(rubber.code)}</span>
									<span class="hidden sm:inline">{rubberLabel(rubber.code)}</span>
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
										<ArrowRight class="size-3.5 shrink-0 text-muted" />
									{/if}
								</span>
							</a>
						{/each}
					</div>
				</Card>
			{/each}

			{#if laterTies.length > 0}
				<Card class="overflow-hidden" flush>
					{#snippet header()}
						<h3 class="text-xs font-bold tracking-wide text-muted-foreground">このあとの担当</h3>
					{/snippet}
					<ul class="divide-y divide-zinc-50">
						{#each laterTies as tie (tie.id)}
							{const startMin = $derived(remainingMin(tie.scheduledStartAt))}
							<li class="flex items-center gap-3 px-4 py-3">
								<span class="w-11 shrink-0 text-sm font-bold text-default tabular-nums">
									{tie.scheduledStartAt ? formatTimeOfDay(tie.scheduledStartAt) : '未定'}
								</span>
								<div class="min-w-0 flex-1">
									<p class="text-2xs font-bold text-zinc-500">{tie.tieCode}</p>
									<p class="truncate text-sm text-zinc-700">
										{tie.teamAName ?? '未定'} vs {tie.teamBName ?? '未定'}
									</p>
								</div>
								{#if startsSoon(startMin)}
									{@render startCountdown(startMin)}
								{/if}
							</li>
						{/each}
					</ul>
					<p class="border-t border-border-subtle px-4 py-2.5 text-xs text-muted-foreground">
						対戦が始まると、種目ごとに審判画面を開けます
					</p>
				</Card>
			{/if}
		</div>
	{/if}
</section>
