<script module lang="ts">
	import { defineMeta } from '@storybook/sveltekit';
	import Card from './Card.svelte';
	import EmptyState from './EmptyState.svelte';

	const { Story } = defineMeta({ title: 'UI/Card', component: Card });
</script>

<Story name="With header">
	{#snippet template()}
		<Card>
			{#snippet header()}
				<h2 class="text-base font-semibold text-default">進行中の対戦</h2>
			{/snippet}
			<p class="text-sm text-muted-foreground">カードの中身</p>
		</Card>
	{/snippet}
</Story>

<Story name="Empty state">
	{#snippet template()}
		<EmptyState message="進行中の対戦はありません" />
	{/snippet}
</Story>
