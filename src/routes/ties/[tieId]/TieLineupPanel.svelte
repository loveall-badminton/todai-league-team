<script lang="ts">
	import { resolve } from '$app/paths';
	import AppButton from '#lib/components/ui/AppButton.svelte';
	import Badge from '#lib/components/ui/Badge.svelte';
	import Card from '#lib/components/ui/Card.svelte';
	import ConfirmDialog from '#lib/components/ui/ConfirmDialog.svelte';
	import { RUBBER_DEFINITIONS } from '#lib/domain/tokyoLeague.ts';
	import { rubberLabel, submissionStatusLabel } from '#lib/domain/tokyoLeagueLabels.ts';
	import type { EntityOption } from '#lib/types/entities.ts';
	import { submissionBadgeColor } from './tiePageHelpers';
	import type { TieAdminLineup } from './tieAdminTypes';

	let {
		side,
		team,
		teamId,
		tieId,
		lineup,
		playerName,
		onLock,
		onUnlock
	}: {
		side: 'A' | 'B';
		team: EntityOption | null;
		teamId: string | null;
		tieId: string;
		lineup: TieAdminLineup | undefined;
		playerName: (id: string) => string;
		onLock: (teamId: string) => Promise<void>;
		onUnlock: (teamId: string) => Promise<void>;
	} = $props();

	let subStatus = $derived(lineup?.submission.status ?? null);
</script>

<Card class="overflow-hidden" flush>
	<!-- Panel header -->
	<div class="flex items-center justify-between border-b border-border-subtle px-5 py-4">
		<div class="flex items-center gap-3">
			<h2 class="text-base font-semibold">{team?.name ?? (side === 'A' ? 'A側' : 'B側')}</h2>
			<Badge color={submissionBadgeColor(subStatus)}>
				{submissionStatusLabel(subStatus)}
			</Badge>
		</div>
		<div class="flex items-center gap-2">
			<!-- Link to team input page -->
			{#if teamId}
				<AppButton
					variant="secondary"
					size="sm"
					href={resolve('/ties/[tieId]/lineups/[teamId]', { tieId, teamId })}
				>
					入力ページ
				</AppButton>
			{/if}
			{#if subStatus === 'locked'}
				{#if teamId}
					<ConfirmDialog
						onConfirm={() => onUnlock(teamId)}
						triggerLabel="承認を解除"
						triggerClass="rounded-lg border border-border bg-white px-3 py-1.5 text-xs font-medium text-muted-emphasis hover:bg-zinc-50"
						title="オーダーの承認を解除しますか？"
						description={`${team?.name ?? side + '側'}のオーダー承認を解除します。チームはオーダーを再編集・再提出できるようになります。`}
						confirmLabel="承認を解除する"
						confirmVariant="warning"
						confirmClass="border border-amber-300"
					/>
				{/if}
			{:else if subStatus === 'submitted'}
				{#if teamId}
					<AppButton variant="violet" size="sm" onclick={() => onLock(teamId)}>承認する</AppButton>
				{/if}
			{/if}
		</div>
	</div>

	<!-- Lineup content -->
	{#if !lineup || subStatus === 'draft' || lineup.items.length === 0}
		<div class="px-5 py-8 text-center">
			<p class="text-sm text-muted">{!lineup ? '未提出' : '下書き中'}</p>
		</div>
	{:else}
		<div class="divide-y divide-zinc-100">
			{#each RUBBER_DEFINITIONS as rubber (rubber.code)}
				{const item = $derived(lineup.items.find((i) => i.rubberCode === rubber.code))}
				<div class="grid grid-cols-[6rem_1fr] gap-3 px-5 py-3.5 sm:grid-cols-[8rem_1fr]">
					<p class="pt-0.5 text-xs font-medium text-muted-foreground">
						{rubberLabel(rubber.code)}
					</p>
					<div class="min-w-0 space-y-0.5">
						{#if item?.player1Id}
							<p class="truncate text-sm">{playerName(item.player1Id)}</p>
						{:else}
							<p class="text-sm text-muted">未入力</p>
						{/if}
						{#if item?.player2Id}
							<p class="truncate text-sm">{playerName(item.player2Id)}</p>
						{/if}
					</div>
				</div>
			{/each}
		</div>
	{/if}
</Card>
