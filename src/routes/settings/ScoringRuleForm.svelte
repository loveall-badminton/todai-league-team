<script lang="ts">
	import AppButton from '#lib/components/ui/AppButton.svelte';
	import AppInput from '#lib/components/ui/AppInput.svelte';
	import FormToast from '#lib/components/ui/FormToast.svelte';
	import { updateScoringRule } from './settings.remote';

	type Rule = {
		id: string;
		code: string;
		name: string;
		maxGames: number;
		gamesToWin: number;
		pointsToWin: number;
		winBy: number;
		maxPoints: number;
		midGameIntervalPoint: number;
	};

	let { rule }: { rule: Rule } = $props();

	const ruleForm = $derived(updateScoringRule.for(rule.id));
</script>

<form {...ruleForm}>
	<input {...ruleForm.fields.id.as('hidden', rule.id)} />

	<div class="mb-4 flex flex-wrap items-start justify-between gap-3">
		<div class="space-y-1">
			<p class="font-mono text-xs text-muted-foreground">{rule.code}</p>
			<AppInput
				{...ruleForm.fields.name.as('text', rule.name)}
				aria-label="ルール名"
				required
				class="w-auto rounded-element border border-border bg-surface px-3 py-1.5 font-bold focus:ring-2 focus:ring-zinc-950"
			/>
		</div>
		<AppButton type="submit">保存</AppButton>
	</div>

	<div class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
		<label class="grid gap-1">
			<span class="text-xs font-normal text-muted-emphasis">最大ゲーム</span>
			<AppInput
				type="number"
				{...ruleForm.fields.maxGames.as('text', String(rule.maxGames))}
				min="1"
			/>
		</label>
		<label class="grid gap-1">
			<span class="text-xs font-normal text-muted-emphasis">必要ゲーム</span>
			<AppInput
				type="number"
				{...ruleForm.fields.gamesToWin.as('text', String(rule.gamesToWin))}
				min="1"
			/>
		</label>
		<label class="grid gap-1">
			<span class="text-xs font-normal text-muted-emphasis">勝利点</span>
			<AppInput
				type="number"
				{...ruleForm.fields.pointsToWin.as('text', String(rule.pointsToWin))}
				min="1"
			/>
		</label>
		<label class="grid gap-1">
			<span class="text-xs font-normal text-muted-emphasis">デュース差</span>
			<AppInput type="number" {...ruleForm.fields.winBy.as('text', String(rule.winBy))} min="1" />
		</label>
		<label class="grid gap-1">
			<span class="text-xs font-normal text-muted-emphasis">上限点</span>
			<AppInput
				type="number"
				{...ruleForm.fields.maxPoints.as('text', String(rule.maxPoints))}
				min="1"
			/>
		</label>
		<label class="grid gap-1">
			<span class="text-xs font-normal text-muted-emphasis">インターバル</span>
			<AppInput
				type="number"
				{...ruleForm.fields.midGameIntervalPoint.as('text', String(rule.midGameIntervalPoint))}
				min="1"
			/>
		</label>
	</div>

	<FormToast result={ruleForm.result} />
</form>
