<!--
@component
画面のいちばん上の見出し。右側の操作は actions に置く。
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { cn } from '#lib/utils/cn.ts';

	let {
		eyebrow,
		title,
		description,
		actions,
		class: className = ''
	}: {
		eyebrow?: string;
		title: string;
		description?: string;
		actions?: Snippet;
		class?: string;
	} = $props();
</script>

<header class={cn('flex flex-wrap items-start justify-between gap-4', className)}>
	<div class="min-w-0 space-y-1">
		{#if eyebrow}
			<p class="text-xs font-medium tracking-wide text-muted-foreground uppercase">{eyebrow}</p>
		{/if}
		<h1 class="text-2xl font-semibold tracking-tight text-default">{title}</h1>
		{#if description}
			<p class="text-sm text-muted-foreground">{description}</p>
		{/if}
	</div>

	{#if actions}
		<div class="w-full shrink-0 sm:w-auto">{@render actions()}</div>
	{/if}
</header>
