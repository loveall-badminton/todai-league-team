<!--
@component
横にスクロールする表や一覧の枠。名前(label)を付け、キーボードでも Tab で選んで矢印キーでスクロールできるようにする。
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn } from '#lib/utils/cn.ts';

	let {
		label,
		class: className = '',
		children,
		...rest
	}: {
		/** 読み上げでの名前(「順位表」など) */
		label: string;
		class?: string;
		children: Snippet;
	} & Omit<HTMLAttributes<HTMLDivElement>, 'class' | 'children'> = $props();
</script>

<!-- スクロールする領域は、中に押せるものがなくてもキーボードで選べる必要がある(WCAG 2.1.1) -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div
	class={cn('overflow-x-auto', className)}
	role="region"
	aria-label={label}
	tabindex="0"
	{...rest}
>
	{@render children()}
</div>
