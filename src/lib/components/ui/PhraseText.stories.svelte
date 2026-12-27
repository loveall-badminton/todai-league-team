<script module lang="ts">
	import { defineMeta } from '@storybook/sveltekit';
	import { expect, within } from 'storybook/test';
	import PhraseText from './PhraseText.svelte';

	// 日本語を文節の切れ目でだけ折り返す(BudouX)。PageHeader・EmptyState・AppDialog の文はこれで出す
	const { Story } = defineMeta({
		title: 'UI/PhraseText',
		component: PhraseText,
		args: { text: '要対応の審判担当はありません。試合の準備ができたら、ここから審判画面を開けます' }
	});
</script>

<Story name="Playground" />

<!-- 同じ幅で並べる。上はふつうの折り返し(語の途中で行が分かれる)、下が PhraseText -->
<Story
	name="Compared"
	play={async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByTestId('phrased').querySelectorAll('wbr').length).toBeGreaterThan(3);
	}}
>
	{#snippet template(args)}
		<div class="grid w-56 gap-4 text-sm text-default">
			<p class="rounded-element border border-border p-3">{args.text}</p>
			<p class="rounded-element border border-border p-3" data-testid="phrased">
				<PhraseText text={args.text} />
			</p>
		</div>
	{/snippet}
</Story>
