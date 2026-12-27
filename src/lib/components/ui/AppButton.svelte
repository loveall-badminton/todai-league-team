<!--
@component
ボタン。見た目は buttonStyles(variant × size)で決まる。リンクの見た目にしたいときも variant を使い、色を手で書かない。
-->
<script lang="ts">
	import { Button } from 'bits-ui';
	import { LoaderCircle } from '@lucide/svelte';
	import type { ComponentProps } from 'svelte';
	import { buttonStyles, type ButtonSize, type ButtonVariant } from './buttonStyles';
	import { cn } from '#lib/utils/cn.ts';

	let {
		variant = 'primary',
		size = 'md',
		loading = false,
		disabled = false,
		class: className = '',
		children,
		...restProps
	}: ComponentProps<typeof Button.Root> & {
		/** 役割。取り返しのつかない操作は danger / dangerLink、表の行の承認ボタンは successSoft / warningSoft */
		variant?: ButtonVariant;
		/** xs は表の行の中、lg は審判画面など指で押す大きなボタン */
		size?: ButtonSize;
		/** 送信中。くるくるを出して押せなくする */
		loading?: boolean;
		disabled?: boolean;
	} = $props();
</script>

<Button.Root
	class={cn(buttonStyles({ variant, size }), className)}
	disabled={loading || disabled}
	aria-busy={loading || undefined}
	{...restProps}
>
	{#if loading}
		<LoaderCircle class="h-4 w-4 motion-safe:animate-spin" />
	{/if}
	{@render children?.()}
</Button.Root>
