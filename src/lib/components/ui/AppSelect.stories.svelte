<script module lang="ts">
	import { defineMeta } from '@storybook/sveltekit';
	import AppSelect from './AppSelect.svelte';
	import AppMultipleSelect from './AppMultipleSelect.svelte';

	const teams = [
		{ value: 'sci', label: '理学部' },
		{ value: 'lit', label: '文学部' },
		{ value: 'eng', label: '工学部' },
		{ value: 'law', label: '法学部' },
		{ value: 'med', label: '医学部' }
	];

	// bits-ui の Select。remote form では name に field.as('select').name を渡す
	const { Story } = defineMeta({
		title: 'UI/AppSelect',
		component: AppSelect,
		args: { items: teams, value: '', placeholder: 'チームを選ぶ', disabled: false }
	});
</script>

<Story name="Single">
	{#snippet template(args)}
		<label class="grid max-w-xs gap-1">
			<span class="text-xs font-medium text-muted-emphasis">A側チーム</span>
			<AppSelect
				items={args.items}
				value={args.value}
				placeholder={args.placeholder}
				disabled={args.disabled}
			/>
		</label>
	{/snippet}
</Story>

<Story name="Selected" args={{ value: 'sci' }}>
	{#snippet template(args)}
		<div class="max-w-xs">
			<AppSelect items={args.items} value={args.value} />
		</div>
	{/snippet}
</Story>

<Story name="Invalid">
	{#snippet template(args)}
		<div class="max-w-xs">
			<AppSelect items={args.items} placeholder="チームを選ぶ" aria-invalid="true" />
		</div>
	{/snippet}
</Story>

<!-- 複数選択。選べない項目は disabled -->
<Story name="Multiple">
	{#snippet template()}
		<div class="max-w-xs">
			<AppMultipleSelect
				name="players"
				placeholder="選手を選ぶ"
				value={['sci']}
				items={[...teams.slice(0, 3), { value: 'out', label: '出場停止の選手', disabled: true }]}
			/>
		</div>
	{/snippet}
</Story>
