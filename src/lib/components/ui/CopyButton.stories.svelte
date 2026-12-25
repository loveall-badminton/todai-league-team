<script module lang="ts">
	import { defineMeta } from '@storybook/sveltekit';
	import { expect, fn, userEvent } from 'storybook/test';
	import CopyButton from './CopyButton.svelte';

	// バックアップの URL やトークンなど、手で写しにくい文字列の横に置く
	const { Story } = defineMeta({
		title: 'UI/CopyButton',
		component: CopyButton,
		args: { text: 'https://todai-league-backup.example/emergency.html' }
	});

	const writeText = fn().mockResolvedValue(undefined);
</script>

<Story
	name="Copies the text"
	play={async ({ args, canvas }) => {
		Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
		await userEvent.click(canvas.getByRole('button', { name: 'クリップボードにコピー' }));
		await expect(writeText).toHaveBeenCalledWith(args.text);
	}}
>
	{#snippet template(args)}
		<div class="flex items-center gap-2 text-sm">
			<code class="rounded-control bg-zinc-100 px-2 py-1 text-xs">{args.text}</code>
			<CopyButton text={args.text} />
		</div>
	{/snippet}
</Story>
