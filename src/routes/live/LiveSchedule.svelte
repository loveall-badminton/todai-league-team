<script lang="ts">
	import { formatTimeOfDay } from '#lib/utils/timeOfDay.ts';
	import Skeleton from '#lib/components/ui/Skeleton.svelte';
	import Card from '#lib/components/ui/Card.svelte';
	import { phaseLabel, tieStatusLabel } from '#lib/domain/tokyoLeagueLabels.ts';
	import type { ScheduleData } from '#lib/server/services/livePageService.ts';
	import type { QueryValue } from '#lib/types/ui.ts';
	import { groupTiesByPhase } from './scheduleHelpers';
	import { statusDotClass, statusTextClass } from '#lib/utils/statusTone.ts';
	import SectionLabel from '#lib/components/ui/SectionLabel.svelte';
	import { resolve } from '$app/paths';
	import { Clock, ArrowRight, CircleCheck, CircleAlert } from '@lucide/svelte';
	import { goto } from '$app/navigation';
	import { cn } from '#lib/utils/cn.ts';

	type ScheduleTie = ScheduleData[number];

	let { query, myTeamId = null }: { query: QueryValue<ScheduleData>; myTeamId?: string | null } =
		$props();

	let grouped = $derived(
		query.current == null ? null : groupTiesByPhase<ScheduleTie>(query.current)
	);

	function isMyTie(tie: ScheduleTie): boolean {
		if (!myTeamId) return false;
		return tie.teamAId === myTeamId || tie.teamBId === myTeamId;
	}

	function showDeadline(tie: ScheduleTie): boolean {
		return (
			!!tie.lineupDueAt && (tie.status === 'lineup_pending' || tie.status === 'lineup_submitted')
		);
	}
</script>

{#if query.current == null}
	<section class="space-y-3" role="status" aria-label="読み込み中">
		<Skeleton class="h-3 w-20" />
		<Card class="divide-y divide-zinc-100 overflow-hidden">
			{#each [0, 1, 2, 3] as i (i)}
				<div class="flex items-center gap-3 px-4 py-3">
					<Skeleton class="h-2 w-2 shrink-0" />
					<Skeleton class="h-3" style="width: {50 + i * 10}%" />
					<Skeleton class="ml-auto h-3 w-10" />
				</div>
			{/each}
		</Card>
	</section>
{:else if (grouped?.length ?? 0) > 0}
	<section class="space-y-3">
		<SectionLabel>進行予定表</SectionLabel>
		<div class="space-y-4">
			{#each grouped! as group (group.phase)}
				<Card class="overflow-hidden" flush>
					{#snippet header()}
						<h3 class="text-xs font-semibold tracking-wide text-muted-foreground">
							{phaseLabel(group.phase)}
						</h3>
					{/snippet}
					<div class="divide-y divide-zinc-50">
						{#each group.ties as tie (tie.id)}
							{const myTie = $derived(isMyTie(tie))}
							{const needsDeadline = $derived(showDeadline(tie))}
							{const lineupSubmitted = $derived(tie.status === 'lineup_submitted')}
							{const hasScore = $derived(
								['playing', 'interval', 'suspended', 'finished', 'confirmed'].includes(tie.status)
							)}
							<a
								href={resolve('/live/ties/[tieId]', { tieId: tie.id })}
								data-sveltekit-preload-data="tap"
								class={cn(
									'relative flex min-h-14 items-center gap-3 px-4 py-3 transition-colors hover:bg-zinc-50 active:bg-zinc-100',
									myTie && 'bg-info-bg/60'
								)}
								style="view-transition-name: tie-card-{tie.id}"
							>
								{#if myTie}
									<span class="absolute inset-y-0 left-0 w-0.5 rounded-full bg-info-border"></span>
								{/if}
								<span
									class={cn(
										'mt-1.5 h-2 w-2 shrink-0 self-start rounded-full',
										statusDotClass(tie.status)
									)}
								></span>
								<!-- main content -->
								<div class="min-w-0 flex-1">
									<!-- meta row: tieCode + time -->
									<div class="flex items-center gap-1.5 text-2xs text-muted">
										<span
											class={cn(
												'shrink-0 font-semibold whitespace-nowrap',
												myTie ? 'text-info' : 'text-zinc-500'
											)}
										>
											{tie.tieCode}
										</span>
										{#if tie.scheduledStartAt}
											<span class="text-muted" aria-hidden="true">·</span>
											<span
												class={cn(
													'inline-flex min-w-0 items-center gap-0.5 whitespace-nowrap tabular-nums',
													myTie ? 'text-info' : 'text-muted'
												)}
											>
												<Clock class="size-3 shrink-0" />
												{formatTimeOfDay(tie.scheduledStartAt)}
											</span>
										{/if}
									</div>
									<!-- team name -->
									<p
										class={cn(
											'truncate text-sm font-semibold',
											myTie ? 'text-zinc-900' : 'text-zinc-700'
										)}
									>
										{tie.teamAName ?? '未定'} vs {tie.teamBName ?? '未定'}
									</p>
									{#if needsDeadline && myTie}
										<div class="mt-0.5 flex flex-wrap items-center gap-2">
											<p
												class={cn(
													'inline-flex items-center gap-1 text-2xs font-medium',
													lineupSubmitted ? 'text-success' : 'text-warning'
												)}
											>
												{#if lineupSubmitted}
													<CircleCheck class="size-3 shrink-0" />
													提出済
												{:else}
													<CircleAlert class="size-3 shrink-0" />
													オーダーは{tie.lineupDueAt}までに提出
												{/if}
											</p>
											{#if myTie && myTeamId && !lineupSubmitted}
												<button
													type="button"
													onclick={(e) => {
														e.preventDefault();
														void goto(
															resolve('/ties/[tieId]/lineups/[teamId]', {
																tieId: tie.id,
																teamId: myTeamId!
															})
														);
													}}
													class="inline-flex items-center rounded-full bg-warning-soft px-2 py-0.5 text-2xs font-semibold text-warning hover:brightness-95"
												>
													<ArrowRight class="size-3 shrink-0" /> 提出する
												</button>
											{/if}
										</div>
									{/if}
								</div>
								<!-- right: score + status stacked -->
								<div class="flex shrink-0 flex-col items-end gap-0.5">
									{#if hasScore}
										<span
											class={cn(
												'text-base leading-tight font-bold tabular-nums',
												tie.status === 'playing' ? 'text-success' : 'text-muted-emphasis'
											)}
										>
											{tie.teamScoreA}–{tie.teamScoreB}
										</span>
									{/if}
									<span class={cn('text-2xs whitespace-nowrap', statusTextClass(tie.status))}>
										{tieStatusLabel(tie.status)}
									</span>
								</div>
							</a>
						{/each}
					</div>
				</Card>
			{/each}
		</div>
	</section>
{/if}
