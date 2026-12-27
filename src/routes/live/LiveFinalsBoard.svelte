<script lang="ts">
	import Skeleton from '#lib/components/ui/Skeleton.svelte';
	import { phaseLabel, spectatorTieStatusLabel } from '#lib/domain/tokyoLeagueLabels.ts';
	import Card from '#lib/components/ui/Card.svelte';
	import type { ScheduleData } from '#lib/server/services/livePageService.ts';
	import type { QueryValue } from '#lib/types/ui.ts';
	import SectionLabel from '#lib/components/ui/SectionLabel.svelte';
	import { cn } from '#lib/utils/cn.ts';

	const FINALS_PHASES = new Set([
		'semifinal',
		'final',
		'third_place',
		'fifth_place',
		'ranking_tiebreaker'
	]);

	let { query }: { query: QueryValue<ScheduleData> } = $props();

	let finalsTies = $derived((query.current ?? []).filter((t) => FINALS_PHASES.has(t.phase)));
</script>

{#if query.current == null}
	<section class="space-y-3" role="status" aria-label="読み込み中">
		<Skeleton class="h-3 w-28" />
		<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
			{#each [0, 1, 2] as i (i)}
				<div class="space-y-2 rounded-container border border-border-subtle bg-surface p-4">
					<Skeleton class="h-2.5 w-16" />
					<div class="flex items-baseline justify-between gap-2">
						<Skeleton class="h-4 w-32" />
						<Skeleton shape="block" class="h-6 w-10" />
					</div>
					<Skeleton class="h-2.5 w-12" />
				</div>
			{/each}
		</div>
	</section>
{:else if finalsTies.length > 0}
	<section class="space-y-3">
		<SectionLabel>決勝トーナメント</SectionLabel>
		<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
			{#each finalsTies as tie (tie.id)}
				<Card class={cn(tie.status === 'playing' ? 'border-success-border' : '')} flush>
					<div class="p-4">
						<div class="flex items-center gap-1.5">
							<p class="text-xs font-bold text-muted">{tie.tieCode}</p>
							<span class="text-muted" aria-hidden="true">·</span>
							<p class="text-xs text-muted">{phaseLabel(tie.phase)}</p>
						</div>
						<div class="mt-1.5 flex items-baseline justify-between gap-2">
							<p class="min-w-0 truncate text-sm font-bold">
								{tie.teamAName ?? '未定'} vs {tie.teamBName ?? '未定'}
							</p>
							{#if ['playing', 'interval', 'suspended', 'finished', 'confirmed'].includes(tie.status)}
								<span
									class={cn(
										'shrink-0 text-lg font-bold tabular-nums',
										tie.status === 'playing' && 'text-success'
									)}
								>
									{tie.teamScoreA}–{tie.teamScoreB}
								</span>
							{/if}
						</div>
						<p class="mt-0.5 text-xs text-muted">{spectatorTieStatusLabel(tie.status)}</p>
					</div>
				</Card>
			{/each}
		</div>
	</section>
{/if}
