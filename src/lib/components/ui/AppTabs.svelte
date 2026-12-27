<!--
@component
タブ。項目ごとに件数を出せる。
-->
<script lang="ts">
	import { Tabs } from 'bits-ui';
	import { cn } from '#lib/utils/cn.ts';
	import type { SelectItemWithCount } from '#lib/types/ui.ts';

	let {
		value = $bindable(''),
		items = [],
		onValueChange,
		listClass = '',
		triggerClass = ''
	}: {
		value?: string;
		items: SelectItemWithCount[];
		onValueChange?: (value: string) => void;
		listClass?: string;
		triggerClass?: string;
	} = $props();

	let normalizedItems = $derived(
		Array.from(new Map(items.map((item) => [item.value, item])).values())
	);
</script>

<Tabs.Root
	bind:value
	onValueChange={(v) => {
		value = v ?? '';
		onValueChange?.(value);
	}}
>
	<Tabs.List class={cn('flex scrollbar-none gap-1.5 overflow-x-auto pb-0.5', listClass)}>
		{#each normalizedItems as item, index (`${item.value}-${index}`)}
			<Tabs.Trigger
				value={item.value}
				class={cn(
					'shrink-0 rounded-full px-3 py-2 text-xs font-normal transition-colors',
					value === item.value
						? 'bg-zinc-900 text-zinc-50'
						: 'border border-border bg-surface text-muted-emphasis hover:border-zinc-400',
					triggerClass
				)}
			>
				{item.label}
				{#if item.count !== undefined}
					<span class={cn('ml-1', value === item.value ? 'text-zinc-300' : 'text-muted')}>
						{item.count}
					</span>
				{/if}
			</Tabs.Trigger>
		{/each}
	</Tabs.List>
</Tabs.Root>
