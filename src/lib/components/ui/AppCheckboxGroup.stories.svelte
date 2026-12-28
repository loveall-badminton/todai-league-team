<script module lang="ts">
	import { defineMeta } from '@storybook/sveltekit';
	import AppCheckboxGroup from './AppCheckboxGroup.svelte';

	// いくつでも選べる一覧。remote form では name に field.as('select multiple').name を渡す
	const { Story } = defineMeta({
		title: 'UI/AppCheckboxGroup',
		component: AppCheckboxGroup
	});
</script>

<!-- 選べない項目は disabled -->
<Story name="Default">
	{#snippet template()}
		<AppCheckboxGroup
			name="teams"
			legend="審判担当"
			value={['sci']}
			items={[
				{ value: 'sci', label: '理学部' },
				{ value: 'lit', label: '文学部' },
				{ value: 'eng', label: '工学部' },
				{ value: 'out', label: '出場停止のチーム', disabled: true }
			]}
		/>
	{/snippet}
</Story>
