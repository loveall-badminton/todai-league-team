<!--
@component
まとまりの枠。白い背景、枠線、rounded-container。
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { cn } from '#lib/utils/cn.ts';

	let {
		children,
		header,
		flush = false,
		class: className = '',
		innerClass: innerClassName = ''
	}: {
		children: Snippet;
		/** カードの上の見出しの行 */
		header?: Snippet;
		/** 中身の余白をなくす(表や一覧を端まで広げるとき) */
		flush?: boolean;
		class?: string;
		innerClass?: string;
	} = $props();
</script>

<div class={cn('rounded-container border border-border bg-surface', className)}>
	{#if header}
		<div class="flex items-center justify-between border-b border-border-subtle px-5 py-4">
			{@render header()}
		</div>
	{/if}
	<div class={cn(!flush && 'p-5', innerClassName)}>
		{@render children()}
	</div>
</div>
