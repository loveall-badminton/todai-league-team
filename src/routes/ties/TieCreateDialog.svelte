<script lang="ts">
	import AppButton from '#lib/components/ui/AppButton.svelte';
	import AppInput from '#lib/components/ui/AppInput.svelte';
	import AppSelect from '#lib/components/ui/AppSelect.svelte';
	import CourtPicker from '#lib/components/CourtPicker.svelte';
	import AppDialog from '#lib/components/ui/AppDialog.svelte';
	import type { EntityOption } from '#lib/types/entities.ts';
	import { create } from './ties.remote';

	type DialogData = {
		scoringRules: { id: string; name?: string; code: string }[];
		teams: EntityOption[];
	};

	let { open = $bindable(false), data }: { open: boolean; data: DialogData } = $props();

	const groupCodeItems = [
		{ value: '', label: '決勝トーナメント' },
		{ value: 'A', label: 'Aリーグ' },
		{ value: 'B', label: 'Bリーグ' }
	];
	const phaseItems = [
		{ value: 'semifinal', label: '準決勝' },
		{ value: 'fifth_place', label: '5位決定戦' },
		{ value: 'third_place', label: '3位決定戦' },
		{ value: 'final', label: '決勝' },
		{ value: 'ranking_tiebreaker', label: '順位決定再試合' }
	];
</script>

<AppDialog bind:open title="対戦を作成" size="xl">
	<form {...create} class="space-y-4">
		<div class="grid gap-3 sm:grid-cols-2">
			<label class="space-y-1">
				<span class="text-xs font-normal text-muted-emphasis">
					コード <span class="text-danger">*</span>
				</span>
				<AppInput {...create.fields.tieCode.as('text', '')} placeholder="A-1" required />
			</label>
			<label class="space-y-1">
				<span class="text-xs font-normal text-muted-emphasis">
					得点ルール <span class="text-danger">*</span>
				</span>
				<AppSelect
					{...create.fields.scoringRuleId.as('select', data.scoringRules[0]?.id ?? '')}
					required
					items={data.scoringRules.map((r: { id: string; name?: string; code: string }) => ({
						value: r.id,
						label: r.name ?? r.code
					}))}
				/>
			</label>
		</div>

		<div class="grid gap-3 sm:grid-cols-3">
			<label class="space-y-1">
				<span class="text-xs font-normal text-muted-emphasis">リーグ</span>
				<AppSelect
					{...create.fields.groupCode.as('select', '')}
					items={groupCodeItems}
					placeholder="決勝トーナメント"
				/>
			</label>
			<label class="space-y-1">
				<span class="text-xs font-normal text-muted-emphasis">フェーズ</span>
				<AppSelect {...create.fields.phase.as('select', 'semifinal')} items={phaseItems} />
			</label>
			<label class="space-y-1">
				<span class="text-xs font-normal text-muted-emphasis">予定時刻</span>
				<AppInput {...create.fields.scheduledStartAt.as('time', '')} />
			</label>
		</div>

		<div class="grid gap-3 sm:grid-cols-2">
			<label class="space-y-1">
				<span class="text-xs font-normal text-muted-emphasis">A側チーム</span>
				<AppSelect
					{...create.fields.teamAId.as('select', '')}
					items={[
						{ value: '', label: '未定' },
						...data.teams.map((t: EntityOption) => ({
							value: t.id,
							label: t.name
						}))
					]}
					placeholder="未定"
				/>
			</label>
			<label class="space-y-1">
				<span class="text-xs font-normal text-muted-emphasis">B側チーム</span>
				<AppSelect
					{...create.fields.teamBId.as('select', '')}
					items={[
						{ value: '', label: '未定' },
						...data.teams.map((t: EntityOption) => ({
							value: t.id,
							label: t.name
						}))
					]}
					placeholder="未定"
				/>
			</label>
		</div>

		<fieldset class="m-0 min-w-0 space-y-1 border-0 p-0">
			<legend class="mb-1 p-0 text-xs font-normal text-muted-emphasis">体育館・コート</legend>
			<CourtPicker
				venueName={create.fields.venue.as('text').name}
				courtBlockCodeName={create.fields.courtBlockCode.as('text').name}
			/>
		</fieldset>

		<div class="flex justify-end gap-2 pt-1">
			<AppButton type="button" variant="secondary" onclick={() => (open = false)}>
				キャンセル
			</AppButton>
			<AppButton type="submit">作成</AppButton>
		</div>
	</form>
</AppDialog>
