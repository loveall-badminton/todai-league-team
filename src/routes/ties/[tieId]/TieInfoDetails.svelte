<script lang="ts">
	import { formatTimeOfDay } from '#lib/utils/timeOfDay.ts';
	import { courtDisplayLabel, phaseLabel, tieStatusLabel } from '#lib/domain/tokyoLeagueLabels.ts';
	import type { TieAdminTie } from './tieAdminTypes';

	let {
		tie,
		hasTeams,
		teamName
	}: {
		tie: TieAdminTie;
		hasTeams: boolean;
		teamName: (id: string | null) => string;
	} = $props();
</script>

<dl class="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
	<div>
		<dt class="text-xs text-muted-foreground">コード</dt>
		<dd class="mt-0.5 font-normal">{tie.tieCode}</dd>
	</div>
	<div>
		<dt class="text-xs text-muted-foreground">ラウンド</dt>
		<dd class="mt-0.5">{phaseLabel(tie.phase)}</dd>
	</div>
	<div>
		<dt class="text-xs text-muted-foreground">状態</dt>
		<dd class="mt-0.5">{tieStatusLabel(tie.status)}</dd>
	</div>
	<div>
		<dt class="text-xs text-muted-foreground">変更あり</dt>
		<dd class="mt-0.5">{tie.scheduleChanged ? 'はい' : 'なし'}</dd>
	</div>
	<div>
		<dt class="text-xs text-muted-foreground">予定時刻</dt>
		<dd class="mt-0.5">{tie.scheduledStartAt ? formatTimeOfDay(tie.scheduledStartAt) : '—'}</dd>
	</div>
	<div>
		<dt class="text-xs text-muted-foreground">体育館・コート</dt>
		<dd class="mt-0.5">
			{tie.venue || tie.courtBlockCode ? courtDisplayLabel(tie.venue, tie.courtBlockCode) : '—'}
		</dd>
	</div>
	<div>
		<dt class="text-xs text-muted-foreground">オーダー期限</dt>
		<dd class="mt-0.5">{tie.lineupDueAt ? formatTimeOfDay(tie.lineupDueAt) : '—'}</dd>
	</div>
	{#if hasTeams}
		<div>
			<dt class="text-xs text-muted-foreground">審判担当</dt>
			<dd class="mt-0.5">
				{tie.officiatingTeamIds.length > 0
					? tie.officiatingTeamIds.map(teamName).join('、')
					: '未割当'}
			</dd>
		</div>
	{/if}
	{#if tie.operationNote}
		<div class="sm:col-span-2 lg:col-span-4">
			<dt class="text-xs text-muted-foreground">運営メモ</dt>
			<dd class="mt-0.5 whitespace-pre-wrap">{tie.operationNote}</dd>
		</div>
	{/if}
	{#if hasTeams && tie.officiatingNote}
		<div class="sm:col-span-2 lg:col-span-4">
			<dt class="text-xs text-muted-foreground">審判メモ</dt>
			<dd class="mt-0.5 whitespace-pre-wrap">{tie.officiatingNote}</dd>
		</div>
	{/if}
</dl>
