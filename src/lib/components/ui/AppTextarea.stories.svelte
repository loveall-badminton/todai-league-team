<script module lang="ts">
	import { defineMeta } from '@storybook/sveltekit';
	import AppTextarea from './AppTextarea.svelte';

	const { Story } = defineMeta({ title: 'UI/AppTextarea', component: AppTextarea });
</script>

<Story name="Default">
	{#snippet template()}
		<label class="grid max-w-md gap-1">
			<span class="text-xs font-medium text-muted-emphasis">選手の一括登録(1行に1人)</span>
			<AppTextarea rows={4} placeholder="山田 太郎" />
		</label>
	{/snippet}
</Story>
