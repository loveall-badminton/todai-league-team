<script module lang="ts">
	import { defineMeta } from '@storybook/sveltekit';
	import { expect, fn, userEvent, waitFor } from 'storybook/test';
	import type { ComponentProps } from 'svelte';
	import LongPressButton from './LongPressButton.svelte';

	// 審判の得点ボタン。指やペンが画面にかすっただけで点が入らないよう、タッチは
	// 長押し(threshold ミリ秒)で確定する。マウスとキーボードは意図した操作なので、すぐ onclick を呼ぶ
	const { Story } = defineMeta({
		title: 'UI/LongPressButton',
		component: LongPressButton,
		args: {
			threshold: 450,
			disabled: false,
			type: 'button',
			onclick: fn(),
			onLongPress: fn(),
			onShortPress: fn()
		},
		// 審判はスマホで使う
		globals: { viewport: { value: 'iphoneSe', isRotated: false } }
	});
</script>

{#snippet scoreButton(args: ComponentProps<typeof LongPressButton>)}
	<LongPressButton
		threshold={args.threshold}
		disabled={args.disabled}
		type="button"
		onclick={args.onclick}
		onLongPress={args.onLongPress}
		onShortPress={args.onShortPress}
		class="flex h-20 w-40 items-center justify-center rounded-container bg-court-a-solid text-3xl font-bold text-white"
	>
		+1
	</LongPressButton>
{/snippet}

<Story
	name="Mouse click scores at once"
	play={async ({ args, canvas }) => {
		await userEvent.click(canvas.getByRole('button', { name: '+1' }));
		await expect(args.onclick).toHaveBeenCalledOnce();
		await expect(args.onLongPress).not.toHaveBeenCalled();
	}}
>
	{#snippet template(args)}
		{@render scoreButton(args)}
	{/snippet}
</Story>

<Story
	name="Touch needs a long press"
	play={async ({ args, canvas }) => {
		const button = canvas.getByRole('button', { name: '+1' });
		// かすっただけ(短いタッチ)では点が入らない
		await userEvent.pointer([{ keys: '[TouchA>]', target: button }, { keys: '[/TouchA]' }]);
		await expect(args.onShortPress).toHaveBeenCalledOnce();
		await expect(args.onLongPress).not.toHaveBeenCalled();
		// タッチのあとにブラウザが送る click でも、点を入れない
		await expect(args.onclick).not.toHaveBeenCalled();
		// threshold より長く押すと確定する。指を離したあとの click で 2 点目は入らない
		await userEvent.pointer({ keys: '[TouchA>]', target: button });
		await waitFor(() => expect(args.onLongPress).toHaveBeenCalledOnce(), { timeout: 2000 });
		await userEvent.pointer({ keys: '[/TouchA]', target: button });
		await expect(args.onclick).not.toHaveBeenCalled();
	}}
>
	{#snippet template(args)}
		{@render scoreButton(args)}
	{/snippet}
</Story>

<!-- iPhone の Safari などは、タップのあとの click を pointerType 'mouse' で送ってくることがある。それでも点は入らない -->
<Story
	name="Tap followed by a click reported as mouse"
	play={async ({ args, canvas }) => {
		const button = canvas.getByRole('button', { name: '+1' });
		const touch = { bubbles: true, cancelable: true, pointerType: 'touch', pointerId: 2 };
		button.dispatchEvent(new PointerEvent('pointerdown', touch));
		button.dispatchEvent(new PointerEvent('pointerup', touch));
		button.dispatchEvent(
			new PointerEvent('click', { bubbles: true, cancelable: true, pointerType: 'mouse' })
		);
		await expect(args.onShortPress).toHaveBeenCalledOnce();
		await expect(args.onclick).not.toHaveBeenCalled();
		// 本当にマウスで押したとき(pointerdown が mouse)は、すぐ点が入る
		await userEvent.click(button);
		await expect(args.onclick).toHaveBeenCalledOnce();
	}}
>
	{#snippet template(args)}
		{@render scoreButton(args)}
	{/snippet}
</Story>

<Story name="Disabled" args={{ disabled: true }}>
	{#snippet template(args)}
		{@render scoreButton(args)}
	{/snippet}
</Story>
