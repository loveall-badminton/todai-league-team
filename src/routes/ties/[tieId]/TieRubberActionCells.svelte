<script lang="ts">
	import { tableCell } from '#lib/components/ui/tableStyles.ts';
	import { resolve } from '$app/paths';
	import { UserRound } from '@lucide/svelte';
	import AppButton from '#lib/components/ui/AppButton.svelte';
	import ConfirmDialog from '#lib/components/ui/ConfirmDialog.svelte';
	import IconMeta from '#lib/components/ui/IconMeta.svelte';
	import { canEnterPaperResult, isConfirmableMatchStatus } from '#lib/domain/matchStatus.ts';
	import { rubberStatusLabel } from '#lib/domain/tokyoLeagueLabels.ts';
	import type { RubberRow } from '#lib/types/entities.ts';
	import { cn } from '#lib/utils/cn.ts';
	import { confirmMatch, getTieAdminPage, unconfirmMatch } from './tie.remote';
	import { statusTextClass } from '#lib/utils/statusTone.ts';
	import TiePaperResultDialog from './TiePaperResultDialog.svelte';

	// TieRubberList の extraCell に入る「状態」「操作」の2セル(<td>)。
	let {
		row,
		teamAName,
		teamBName,
		onChanged
	}: {
		row: RubberRow;
		teamAName: string;
		teamBName: string;
		/** 結果を変えたあと。画面のデータは操作の応答に載って届いている */
		onChanged: () => void;
	} = $props();
</script>

<td class={tableCell()}>
	<span class={cn('text-xs', statusTextClass(row.status))}>
		{rubberStatusLabel(row.status)}
	</span>
</td>
<td class={tableCell()}>
	<div class="flex flex-wrap items-center gap-2">
		{#if row.refereeName}
			<IconMeta
				Icon={UserRound}
				label="審判"
				value={row.refereeName}
				class="text-xs text-zinc-700"
				iconClass="size-3 shrink-0"
			/>
		{/if}
		{#if row.matchId}
			<AppButton
				variant="secondary"
				size="sm"
				href={resolve('/referee/[matchId]', { matchId: row.matchId })}
			>
				スコア入力
			</AppButton>
		{:else}
			<span class="text-xs text-muted">—</span>
		{/if}
		{#if row.matchId && canEnterPaperResult(row.matchStatus ?? '')}
			<TiePaperResultDialog {row} {teamAName} {teamBName} onEntered={onChanged} />
		{/if}
		{#if row.matchId && row.matchStatus === 'confirmed'}
			<ConfirmDialog
				onConfirm={async () => {
					await unconfirmMatch({ matchId: row.matchId! }).updates(getTieAdminPage);
					onChanged();
				}}
				triggerLabel="承認解除"
				triggerVariant="warningSoft"
				triggerSize="xs"
				title="試合結果の承認を解除しますか？"
				description="承認を解除すると審判画面での再操作が可能になります。"
				confirmLabel="承認を解除する"
				confirmVariant="warning"
				confirmClass="border border-warning-border"
			/>
		{:else if row.matchId && isConfirmableMatchStatus(row.matchStatus ?? '') && row.refereeName && row.winnerConfirmedAt && row.winnerConfirmedBySide}
			<ConfirmDialog
				onConfirm={async () => {
					await confirmMatch({ matchId: row.matchId! }).updates(getTieAdminPage);
					onChanged();
				}}
				triggerLabel="運営承認"
				triggerVariant="successSoft"
				triggerSize="xs"
				title="試合結果を運営承認しますか？"
				description="承認後は審判画面を含むすべての画面で結果の変更ができなくなります。"
				confirmLabel="運営承認する"
				confirmVariant="success"
			/>
		{/if}
	</div>
</td>
