<!--
@component
ボタン。href を渡すとリンク(`<a>`)、渡さなければ `<button>`。見た目は buttonStyles(variant × size)で決まる。
リンクの見た目にしたいときも variant を使い、色を手で書かない。
-->
<script lang="ts">
	import { LoaderCircle } from '@lucide/svelte';
	import type { Snippet } from 'svelte';
	import type { HTMLAnchorAttributes, HTMLButtonAttributes } from 'svelte/elements';
	import { buttonStyles, type ButtonSize, type ButtonVariant } from './buttonStyles';
	import { cn } from '#lib/utils/cn.ts';

	type Props = (HTMLButtonAttributes & HTMLAnchorAttributes) & {
		/** 役割。取り返しのつかない操作は danger / dangerLink、表の行の承認ボタンは successSoft / warningSoft */
		variant?: ButtonVariant;
		/** xs は表の行の中、lg は審判画面など指で押す大きなボタン */
		size?: ButtonSize;
		/** 送信中。くるくるを出して押せなくする */
		loading?: boolean;
		disabled?: boolean;
		children?: Snippet;
	};

	let {
		variant = 'primary',
		size = 'md',
		loading = false,
		disabled = false,
		class: className = '',
		href,
		type,
		children,
		...restProps
	}: Props = $props();

	const inactive = $derived(loading || disabled);
	// href は呼ぶ側が resolve() したものを渡す。押せないリンクは href を外す
	const linkProps = $derived({ href: inactive ? undefined : href });
</script>

{#if href}
	<!-- 押せないリンクは href を外す(a に disabled はない)。href のない a には Tab で止まらない -->
	<a
		{...linkProps}
		role={inactive ? 'link' : undefined}
		class={cn(buttonStyles({ variant, size }), className)}
		aria-disabled={inactive || undefined}
		aria-busy={loading || undefined}
		{...restProps}
	>
		{#if loading}
			<LoaderCircle class="h-4 w-4 motion-safe:animate-spin" />
		{/if}
		{@render children?.()}
	</a>
{:else}
	<button
		{type}
		class={cn(buttonStyles({ variant, size }), className)}
		disabled={inactive}
		aria-busy={loading || undefined}
		{...restProps}
	>
		{#if loading}
			<LoaderCircle class="h-4 w-4 motion-safe:animate-spin" />
		{/if}
		{@render children?.()}
	</button>
{/if}
