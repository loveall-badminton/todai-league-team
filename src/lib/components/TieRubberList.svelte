<script lang="ts">
	import ScrollRegion from '#lib/components/ui/ScrollRegion.svelte';
	import type { Snippet } from 'svelte';
	import { rubberLabel } from '#lib/domain/tokyoLeagueLabels.ts';
	import { cn } from '#lib/utils/cn.ts';
	import type { RubberRow } from '#lib/types/entities.ts';

	let {
		rubbers,
		teamAName,
		teamBName,
		extraHead,
		extraCell
	}: {
		rubbers: RubberRow[];
		teamAName: string;
		teamBName: string;
		extraHead?: Snippet;
		extraCell?: Snippet<[RubberRow]>;
	} = $props();
</script>

{#snippet playerNames(names: string[], side: 'A' | 'B', rubber: RubberRow)}
	{const isWinner = $derived(rubber.winnerSide === side)}
	{const isLoser = $derived(!!rubber.winnerSide && !isWinner)}
	{#if names.length > 0}
		<div class="space-y-0.5">
			{#each names as name, i (name + i)}
				<div class={cn(isWinner ? 'font-semibold text-zinc-950' : 'text-zinc-700')}>
					{name}
				</div>
			{/each}
			{#if isLoser && rubber.loserLabel}
				<p class="text-2xs text-muted">{rubber.loserLabel}</p>
			{/if}
		</div>
	{:else}
		<span class="text-muted">—</span>
	{/if}
{/snippet}

{#snippet scoreCell(rubber: RubberRow)}
	{const isPlaying = $derived(rubber.status === 'playing')}
	{#if rubber.gamesScore !== null}
		<p
			class={cn(
				'tabular-nums',
				rubber.winnerSide
					? 'font-extrabold text-success'
					: isPlaying
						? 'font-bold text-success'
						: 'font-bold text-zinc-600'
			)}
		>
			{rubber.gamesScore}
		</p>
		{#each rubber.gameDetails as g (g.gameNo)}
			<p
				class={cn(
					'tabular-nums',
					isPlaying && g.gameNo === rubber.gameDetails.length
						? 'font-medium text-success'
						: 'text-muted',
					'text-2xs'
				)}
			>
				{g.scoreA}–{g.scoreB}
			</p>
		{/each}
	{:else}
		<span class="text-muted">—</span>
	{/if}
{/snippet}

<!-- Full table layout (tie detail style) -->
<ScrollRegion label="種目の一覧">
	<table class="w-full min-w-[18rem] text-sm text-nowrap sm:min-w-150">
		<thead>
			<tr class="border-b border-zinc-100">
				<th
					class="w-24 px-2 py-3 text-left text-2xs font-medium text-muted sm:w-32 sm:px-4 sm:text-xs"
					>種目</th
				>
				<th class="px-2 py-3 text-left text-2xs font-medium text-muted sm:px-4 sm:text-xs"
					>{teamAName}</th
				>
				<th
					class="w-20 px-2 py-3 text-center text-2xs font-medium text-muted sm:w-24 sm:px-4 sm:text-xs"
					>スコア</th
				>
				<th class="px-2 py-3 text-left text-2xs font-medium text-muted sm:px-4 sm:text-xs"
					>{teamBName}</th
				>
				{@render extraHead?.()}
			</tr>
		</thead>
		<tbody>
			{#each rubbers as rubber (rubber.id)}
				{const isPlaying = $derived(rubber.status === 'playing')}
				<tr class={cn('border-b border-zinc-100 last:border-0', isPlaying && 'bg-success-bg')}>
					<td class="px-2 py-3 font-medium sm:px-4">{rubberLabel(rubber.code)}</td>
					<td class="px-2 py-3 text-sm sm:px-4"
						>{@render playerNames(rubber.playersA, 'A', rubber)}</td
					>
					<td class="px-2 py-3 text-center sm:px-4">{@render scoreCell(rubber)}</td>
					<td class="px-2 py-3 text-sm sm:px-4"
						>{@render playerNames(rubber.playersB, 'B', rubber)}</td
					>
					{@render extraCell?.(rubber)}
				</tr>
			{:else}
				<tr>
					<td colspan="99" class="px-4 py-6 text-center text-sm text-muted">
						種目が作成されていません
					</td>
				</tr>
			{/each}
		</tbody>
	</table>
</ScrollRegion>
