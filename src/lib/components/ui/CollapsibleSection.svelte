<!--
@component
ふだんは閉じておく中身。見出しを押すと開く。
-->
<script lang="ts">
	import { Collapsible } from 'bits-ui';
	import { cn } from '#lib/utils/cn.ts';
	import { ChevronDown } from '@lucide/svelte';

	let {
		title,
		class: className = '',
		flush = false,
		children
	}: {
		title: string;
		/** 見出しに足すクラス */
		class?: string;
		/** 中身に余白を付けない(一覧をそのまま入れるとき) */
		flush?: boolean;
		children?: import('svelte').Snippet;
	} = $props();
</script>

<Collapsible.Root>
	<Collapsible.Trigger
		class={cn(
			'group flex w-full cursor-pointer items-center justify-between px-5 py-3 text-sm font-normal text-zinc-700 hover:bg-zinc-100',
			className
		)}
	>
		{title}
		<ChevronDown
			class={cn(
				'size-4 shrink-0 text-muted transition-transform duration-200 group-data-[state=open]:rotate-180 motion-reduce:transition-none'
			)}
		/>
	</Collapsible.Trigger>
	<Collapsible.Content
		class="grid transition-[grid-template-rows] duration-200 ease-out data-[state=closed]:grid-rows-[0fr] data-[state=open]:grid-rows-[1fr] motion-reduce:transition-none"
	>
		<div class={cn('overflow-hidden', !flush && 'px-5 py-4')}>
			{@render children?.()}
		</div>
	</Collapsible.Content>
</Collapsible.Root>
