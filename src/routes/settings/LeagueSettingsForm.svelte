<script lang="ts">
	import AppButton from '#lib/components/ui/AppButton.svelte';
	import AppInput from '#lib/components/ui/AppInput.svelte';
	import AppSelect from '#lib/components/ui/AppSelect.svelte';
	import FormToast from '#lib/components/ui/FormToast.svelte';
	import type { SelectItem } from '#lib/types/ui.ts';
	import { updateSettings } from './settings.remote';

	let {
		settings,
		scoringRuleItems,
		lineupRevealItems
	}: {
		settings: {
			eventName: string | null;
			groupStageScoringRuleId: string | null;
			knockoutScoringRuleId: string | null;
			tiebreakerScoringRuleId: string | null;
			lineupRevealPolicy: 'on_tie_start' | 'manual';
			defaultLineupDueMinutesBefore: number;
			tournamentDate: string | null;
		};
		scoringRuleItems: SelectItem[];
		lineupRevealItems: SelectItem[];
	} = $props();
	const uid = $props.id();
</script>

<form {...updateSettings} class="space-y-4">
	<FormToast result={updateSettings.result} />
	<div class="grid gap-1">
		<label for="{uid}-event-name" class="text-sm font-normal text-zinc-700">大会名</label>
		<AppInput
			id="{uid}-event-name"
			{...updateSettings.fields.eventName.as('text', settings.eventName ?? '')}
			required
		/>
		{#each updateSettings.fields.eventName.issues() ?? [] as issue, index (`${issue.message}-${index}`)}
			<span class="text-xs text-danger">{issue.message}</span>
		{/each}
	</div>

	<div class="grid gap-1">
		<label for="{uid}-tournament-date" class="text-sm font-normal text-zinc-700">大会実施日</label>
		<AppInput
			id="{uid}-tournament-date"
			{...updateSettings.fields.tournamentDate.as('date', settings.tournamentDate ?? '')}
			class="max-w-xs"
		/>
		<p class="text-xs text-muted-foreground">
			開始時刻・オーダー提出期限 (HH:mm)
			をこの日の時刻として扱います。未設定の場合は当日として扱われます。
		</p>
		{#each updateSettings.fields.tournamentDate.issues() ?? [] as issue, index (`${issue.message}-${index}`)}
			<span class="text-xs text-danger">{issue.message}</span>
		{/each}
	</div>

	<div class="grid gap-4 sm:grid-cols-3">
		<label class="grid gap-1">
			<span class="text-sm font-normal text-zinc-700">予選ルール</span>
			<AppSelect
				{...updateSettings.fields.groupStageScoringRuleId.as(
					'select',
					settings.groupStageScoringRuleId ?? ''
				)}
				items={scoringRuleItems}
			/>
		</label>
		<label class="grid gap-1">
			<span class="text-sm font-normal text-zinc-700">決勝トーナメントルール</span>
			<AppSelect
				{...updateSettings.fields.knockoutScoringRuleId.as(
					'select',
					settings.knockoutScoringRuleId ?? ''
				)}
				items={scoringRuleItems}
			/>
		</label>
		<label class="grid gap-1">
			<span class="text-sm font-normal text-zinc-700">順位決定再試合</span>
			<AppSelect
				{...updateSettings.fields.tiebreakerScoringRuleId.as(
					'select',
					settings.tiebreakerScoringRuleId ?? ''
				)}
				items={scoringRuleItems}
			/>
		</label>
	</div>

	<div class="grid gap-4 sm:grid-cols-2">
		<label class="grid gap-1">
			<span class="text-sm font-normal text-zinc-700">オーダー公開</span>
			<AppSelect
				{...updateSettings.fields.lineupRevealPolicy.as(
					'select',
					settings.lineupRevealPolicy ?? 'on_tie_start'
				)}
				items={lineupRevealItems}
			/>
		</label>
		<label class="grid gap-1">
			<span class="text-sm font-normal text-zinc-700">提出期限 (開始前の分数)</span>
			<AppInput
				type="number"
				{...updateSettings.fields.defaultLineupDueMinutesBefore.as(
					'text',
					String(settings.defaultLineupDueMinutesBefore)
				)}
				min="0"
			/>
		</label>
	</div>

	<div class="flex justify-end border-t border-border-subtle pt-4">
		<AppButton type="submit">保存</AppButton>
	</div>
</form>
