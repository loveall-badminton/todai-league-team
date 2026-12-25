<script module lang="ts">
	import { defineMeta } from '@storybook/sveltekit';
	import { expect, fn, screen, userEvent } from 'storybook/test';
	import CopyButton from './CopyButton.svelte';

	// バックアップの URL やトークンなど、手で写しにくい文字列の横に置く
	const { Story } = defineMeta({
		title: 'UI/CopyButton',
		component: CopyButton,
		args: { text: 'https://todai-league-backup.example/emergency.html', label: 'URL をコピー' }
	});

	// Storybook は見本ごとに fn() の中身を戻すので、振る舞いは play の中で決める
	const writeText = fn();
	const refuse = fn();
</script>

<Story
	name="Copies the text"
	play={async ({ args, canvas }) => {
		writeText.mockResolvedValue(undefined);
		Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
		await userEvent.click(canvas.getByRole('button', { name: 'URL をコピー' }));
		await expect(writeText).toHaveBeenCalledWith(args.text);
		await expect(await canvas.findByText('コピーしました')).toBeInTheDocument();
	}}
>
	{#snippet template(args)}
		<div class="flex items-center gap-2 text-sm">
			<code class="rounded-control bg-zinc-100 px-2 py-1 text-xs">{args.text}</code>
			<CopyButton text={args.text} label={args.label} />
		</div>
	{/snippet}
</Story>

<Story
	name="Says when copying fails"
	play={async ({ canvas }) => {
		refuse.mockRejectedValue(new Error('NotAllowedError'));
		Object.defineProperty(navigator, 'clipboard', {
			value: { writeText: refuse },
			configurable: true
		});
		await userEvent.click(canvas.getByRole('button', { name: 'URL をコピー' }));
		await expect(await screen.findByText(/コピーできませんでした/)).toBeInTheDocument();
	}}
/>
