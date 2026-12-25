<script module lang="ts">
	import { defineMeta } from '@storybook/sveltekit';
	import Card from './Card.svelte';
	import Skeleton from './Skeleton.svelte';

	// 読み込み中の形。ライブ画面の一覧や順位表で、データが届くまでこの形を表示する
	const { Story } = defineMeta({
		title: 'UI/Skeleton',
		component: Skeleton,
		args: { shape: 'line', class: 'h-3 w-40' },
		argTypes: { shape: { control: 'inline-radio', options: ['line', 'block'] } }
	});
</script>

<Story name="Playground" />

<Story name="List rows">
	{#snippet template()}
		<div role="status" aria-label="読み込み中">
			<Card class="divide-y divide-zinc-100 overflow-hidden" flush>
				{#each [0, 1, 2, 3] as i (i)}
					<div class="flex items-center gap-3 px-4 py-3">
						<Skeleton class="h-2 w-2 shrink-0" />
						<Skeleton class="h-3" style="width: {50 + i * 10}%" />
						<Skeleton class="ml-auto h-3 w-10" />
					</div>
				{/each}
			</Card>
		</div>
	{/snippet}
</Story>

<Story name="Chart">
	{#snippet template()}
		<div role="status" aria-label="読み込み中"><Skeleton shape="block" class="h-32" /></div>
	{/snippet}
</Story>
