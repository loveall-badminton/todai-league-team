<script lang="ts">
	import { formatTimeOfDay } from '#lib/utils/timeOfDay.ts';
	import Badge from '#lib/components/ui/Badge.svelte';
	import { resolve } from '$app/paths';
	import { ArrowRight, Award, ChevronDown, GripVertical } from '@lucide/svelte';
	import { createSortable } from '@dnd-kit/svelte/sortable';
	import { courtDisplayLabel, phaseLabel } from '#lib/domain/tokyoLeagueLabels.ts';
	import AppButton from '#lib/components/ui/AppButton.svelte';
	import IconMeta from '#lib/components/ui/IconMeta.svelte';
	import StatusBadge from '#lib/components/StatusBadge.svelte';
	import type { RemoteQueryUpdate } from '$app/server';
	import type { TieSummary } from '#lib/server/repositories/tokyoLeagueRepository.ts';
	import TieEditForm from '#lib/components/TieEditForm.svelte';
	import type { EntityOption } from '#lib/types/entities.ts';
	import { cn } from '#lib/utils/cn.ts';

	let {
		tie,
		index,
		sortable: sortableEnabled = true,
		teams = [],
		updates = []
	}: {
		tie: TieSummary;
		index: number;
		sortable?: boolean;
		teams?: EntityOption[];
		/** 編集の保存で一緒に読み直すクエリ(TieEditForm に渡す) */
		updates?: RemoteQueryUpdate[];
	} = $props();

	let open = $state(false);

	const sortable = createSortable({
		get id() {
			return tie.id;
		},
		get index() {
			return index;
		},
		get disabled() {
			return !sortableEnabled;
		}
	});
</script>

<div
	{@attach sortable.attach}
	class={cn(
		'overflow-hidden rounded-element border border-zinc-200 bg-surface',
		sortable.isDragging && 'opacity-40'
	)}
>
	<div>
		<div class="flex items-stretch">
			{#if sortableEnabled}
				<div
					{@attach sortable.attachHandle}
					aria-label="ドラッグして並べ替え"
					class="flex shrink-0 cursor-grab items-center border-r border-zinc-100 px-3 text-zinc-300 hover:text-zinc-500"
				>
					<GripVertical class="h-4 w-4" />
				</div>
			{/if}

			<button
				type="button"
				aria-expanded={open}
				onclick={() => (open = !open)}
				class="group/tie flex flex-1 items-center justify-between gap-3 px-4 py-3 text-left"
			>
				<div class="flex min-w-0 flex-col gap-0.5">
					<div class="flex flex-wrap items-center gap-2">
						<span class="font-bold text-zinc-950">{tie.tieCode}</span>
						<StatusBadge status={tie.status} />
						{#if tie.scheduleChanged}
							<Badge tone="warning">変更</Badge>
						{/if}
					</div>
					<p class="truncate text-sm text-zinc-600">
						{tie.teamAName ?? '未定'} <span class="text-muted">vs</span>
						{tie.teamBName ?? '未定'}
					</p>
					<p class="text-xs text-muted">
						{phaseLabel(tie.phase)}
						{#if tie.scheduledStartAt}· {formatTimeOfDay(tie.scheduledStartAt)}{/if}
						{#if tie.venue || tie.courtBlockCode}· {courtDisplayLabel(
								tie.venue,
								tie.courtBlockCode
							)}{/if}
					</p>
				</div>
				<div class="flex shrink-0 items-center gap-2">
					{#if tie.status === 'playing' || tie.status === 'finished' || tie.status === 'confirmed'}
						<div class="flex flex-col items-end">
							<span
								class={cn(
									'text-sm font-bold tabular-nums',
									tie.status === 'playing' ? 'text-success' : 'text-zinc-700'
								)}
							>
								{tie.teamScoreA}–{tie.teamScoreB}
							</span>
							{#if tie.winnerTeamId}
								<IconMeta
									Icon={Award}
									label="勝者"
									value={(tie.winnerTeamId === tie.teamAId ? tie.teamAName : tie.teamBName) ??
										'未定'}
									class="text-2xs font-normal text-success"
									iconClass="size-3 shrink-0"
								/>
							{/if}
						</div>
					{/if}
					<ChevronDown
						class={cn(
							'size-4 text-zinc-400 transition-transform motion-reduce:transition-none',
							open && 'rotate-180'
						)}
					/>
				</div>
			</button>
			<a
				href={resolve('/ties/[tieId]', { tieId: tie.id })}
				data-sveltekit-preload-data="tap"
				class="hidden shrink-0 items-center border-l border-zinc-100 px-4 text-xs font-normal text-zinc-600 hover:bg-zinc-50 sm:flex"
			>
				詳細 <ArrowRight class="inline size-3" />
			</a>
		</div>

		{#if open}
			<div class="border-t border-zinc-100 px-5 py-4">
				<TieEditForm {tie} {teams} id={tie.id} {updates}>
					<div class="flex items-center justify-between">
						<AppButton variant="primary">保存</AppButton>
						<a
							href={resolve('/ties/[tieId]', { tieId: tie.id })}
							data-sveltekit-preload-data="tap"
							class="text-xs text-muted hover:text-zinc-700 hover:underline"
						>
							詳細を開く <ArrowRight class="inline size-3" />
						</a>
					</div>
				</TieEditForm>
			</div>
		{/if}
	</div>
</div>
