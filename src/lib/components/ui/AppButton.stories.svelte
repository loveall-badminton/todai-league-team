<script module lang="ts">
	import { defineMeta } from '@storybook/sveltekit';
	import AppButton from './AppButton.svelte';
	import { BUTTON_SIZES, BUTTON_VARIANTS } from '../../../stories/designCatalog';

	const { Story } = defineMeta({
		title: 'UI/AppButton',
		component: AppButton,
		args: { variant: 'primary', size: 'md', disabled: false, loading: false },
		argTypes: {
			variant: { control: 'select', options: BUTTON_VARIANTS },
			size: { control: 'inline-radio', options: BUTTON_SIZES }
		}
	});
</script>

<Story name="Playground">
	{#snippet template(args)}
		<AppButton
			variant={args.variant}
			size={args.size}
			disabled={args.disabled}
			loading={args.loading}
			type="button"
		>
			保存する
		</AppButton>
	{/snippet}
</Story>

<!-- 確認が要る操作は ConfirmDialog、取り返しのつかない操作は danger / dangerLink にして離して置く -->
<Story name="All variants">
	{#snippet template()}
		<div class="space-y-3">
			{#each BUTTON_VARIANTS as variant (variant)}
				<div class="flex flex-wrap items-center gap-2">
					<span class="w-28 shrink-0 font-mono text-xs text-muted">{variant}</span>
					{#each BUTTON_SIZES as size (size)}
						<AppButton {variant} {size} type="button">{size}</AppButton>
					{/each}
					<AppButton {variant} type="button" disabled>無効</AppButton>
				</div>
			{/each}
		</div>
	{/snippet}
</Story>
