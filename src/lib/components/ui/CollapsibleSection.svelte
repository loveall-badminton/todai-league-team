<!--
@component
ふだんは閉じておく中身。見出しを押すと開く。ブラウザの `<details>` / `<summary>`。
-->
<script lang="ts">
	import { cn } from '#lib/utils/cn.ts';
	import { ChevronDown } from '@lucide/svelte';

	let {
		title,
		class: className = '',
		children
	}: {
		title: string;
		class?: string;
		children?: import('svelte').Snippet;
	} = $props();
</script>

<details class="group">
	<summary
		class={cn(
			'flex w-full cursor-pointer list-none items-center justify-between px-5 py-3 text-sm font-normal text-zinc-700 hover:bg-zinc-100 [&::-webkit-details-marker]:hidden',
			className
		)}
	>
		{title}
		<ChevronDown
			class="size-4 shrink-0 text-muted transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none"
			aria-hidden="true"
		/>
	</summary>
	<div class="px-5 py-4">
		{@render children?.()}
	</div>
</details>
