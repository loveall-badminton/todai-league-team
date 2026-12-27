<!--
@component
画面のいちばん上の見出し。右側の操作は actions に置く。
-->
<script lang="ts">
	import PhraseText from './PhraseText.svelte';
	import type { Snippet } from 'svelte';
	import { cn } from '#lib/utils/cn.ts';

	let {
		eyebrow,
		title,
		description,
		actions,
		titleHidden = false,
		class: className = ''
	}: {
		eyebrow?: string;
		title: string;
		description?: string;
		actions?: Snippet;
		/** 見出しを読み上げ用にだけ残す。タブなどで画面の名前がすでに見えているとき(ライブ画面) */
		titleHidden?: boolean;
		class?: string;
	} = $props();
</script>

<header class={cn('flex flex-wrap items-start justify-between gap-4', className)}>
	<div class={cn('min-w-0 space-y-1', titleHidden && 'sr-only')}>
		{#if eyebrow}
			<p class="text-xs font-normal tracking-wide text-muted-foreground uppercase">{eyebrow}</p>
		{/if}
		<h1 class="text-2xl font-bold tracking-tight text-default"><PhraseText text={title} /></h1>
		{#if description}
			<p class="text-sm text-muted-foreground"><PhraseText text={description} /></p>
		{/if}
	</div>

	{#if actions}
		<div class="w-full shrink-0 sm:w-auto">{@render actions()}</div>
	{/if}
</header>
