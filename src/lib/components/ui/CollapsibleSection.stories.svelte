<script module lang="ts">
	import { defineMeta } from '@storybook/sveltekit';
	import CollapsibleSection from './CollapsibleSection.svelte';

	// ふだんは閉じておく操作(審判画面の「高度な操作」など)
	const { Story } = defineMeta({
		title: 'UI/CollapsibleSection',
		component: CollapsibleSection,
		args: { title: 'レット' }
	});
</script>

<Story name="Default">
	{#snippet template(args)}
		<div
			class="max-w-sm divide-y divide-border-subtle rounded-container border border-border bg-surface"
		>
			<CollapsibleSection title={args.title}>
				<p class="text-sm text-muted-foreground">ラリーをやり直します。得点は入りません。</p>
			</CollapsibleSection>
			<CollapsibleSection title="棄権">
				<p class="text-sm text-muted-foreground">棄権したペアを選びます。</p>
			</CollapsibleSection>
		</div>
	{/snippet}
</Story>
