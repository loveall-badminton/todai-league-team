<script module lang="ts">
	import { defineMeta } from '@storybook/sveltekit';
	import AppCheckbox from './AppCheckbox.svelte';

	const { Story } = defineMeta({
		title: 'UI/AppCheckbox',
		component: AppCheckbox,
		args: { label: '出場可', checked: false, disabled: false, variant: 'default' },
		argTypes: { variant: { control: 'inline-radio', options: ['default', 'danger'] } }
	});
</script>

<Story name="Playground">
	{#snippet template(args)}
		<AppCheckbox
			label={args.label}
			checked={args.checked}
			disabled={args.disabled}
			variant={args.variant}
		/>
	{/snippet}
</Story>

<Story name="States">
	{#snippet template()}
		<div class="space-y-3">
			<AppCheckbox label="未選択" />
			<AppCheckbox label="選択" checked />
			<AppCheckbox label="無効" disabled />
			<AppCheckbox label="棄権にする" variant="danger" checked />
		</div>
	{/snippet}
</Story>
