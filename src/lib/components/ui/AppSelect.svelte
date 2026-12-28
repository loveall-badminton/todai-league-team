<!--
@component
一つ選ぶ選択欄(bits-ui の Select)。複数選ぶときは AppMultipleSelect。
-->
<script lang="ts">
	import { tick } from 'svelte';
	import { Select } from 'bits-ui';
	import { ChevronDown } from '@lucide/svelte';
	import { cn } from '#lib/utils/cn.ts';
	import type { SelectItem } from '#lib/types/ui.ts';

	let {
		name,
		value = $bindable(''),
		placeholder = '選択',
		required = false,
		disabled = false,
		items,
		class: className = '',
		onValueChange,
		'aria-invalid': ariaInvalid = undefined,
		'aria-label': ariaLabel = undefined,
		...restProps
	}: {
		/** remote form では field.as('select').name を渡す */
		name?: string;
		value?: string;
		placeholder?: string;
		required?: boolean;
		disabled?: boolean;
		items: SelectItem[];
		class?: string;
		onValueChange?: (value: string) => void;
		'aria-invalid'?: boolean | 'false' | 'true';
		/**
		 * 見える <label> の中に置けないときの名前。ボタンは combobox なので、中の文字(選んだ値)は
		 * 名前にならない
		 */
		'aria-label'?: string;
	} = $props();

	let normalizedItems = $derived(
		Array.from(new Map(items.map((item) => [item.value, item])).values())
	);
	let selectedLabel = $derived(
		normalizedItems.find((i) => i.value === value)?.label ?? placeholder
	);
	const invalid = $derived(ariaInvalid === true || ariaInvalid === 'true');

	// form reset 後も選択値を維持する(hidden input だけリセットされるのを防ぐ)
	function keepValueOnFormReset(node: HTMLElement) {
		const form = node.closest('form');
		if (!form) return;
		const handleReset = async () => {
			const valueBeforeReset = value;
			await tick();
			value = valueBeforeReset;
		};
		form.addEventListener('reset', handleReset, { capture: true });
		return () => form.removeEventListener('reset', handleReset, { capture: true });
	}
</script>

<Select.Root
	type="single"
	{name}
	bind:value
	{required}
	{disabled}
	{...restProps}
	items={normalizedItems.map((i) => ({ value: i.value, label: i.label, disabled: false }))}
	onValueChange={(v) => onValueChange?.(v ?? '')}
>
	<Select.Trigger
		{@attach keepValueOnFormReset}
		aria-invalid={ariaInvalid}
		aria-label={ariaLabel}
		class={cn(
			'flex w-full items-center justify-between rounded-element border bg-surface px-3 py-2.5 text-sm outline-none focus:ring-2 disabled:opacity-50',
			invalid ? 'border-danger-solid focus:ring-danger-solid' : 'border-border focus:ring-focus',
			className
		)}
	>
		<Select.Value>
			<span class={cn(value ? 'text-zinc-900' : 'text-muted')}>{selectedLabel}</span>
		</Select.Value>
		<ChevronDown class="h-4 w-4 shrink-0 text-muted" />
	</Select.Trigger>
	<Select.Content
		class="z-50 min-w-32 overflow-hidden rounded-element border border-border bg-surface shadow-md"
		sideOffset={4}
	>
		<!-- 項目が多いときは高さを抑えてスクロールさせる(上限なしだと画面外に切れて選べなくなる) -->
		<Select.Viewport
			class="max-h-[min(16rem,var(--bits-select-content-available-height,16rem))] overflow-y-auto p-1"
		>
			{#each normalizedItems as item, index (`${item.value}-${index}`)}
				<Select.Item
					value={item.value}
					label={item.label}
					class="relative flex cursor-default items-center rounded-control px-3 py-2 text-sm text-zinc-700 outline-none select-none data-highlighted:bg-zinc-100 data-selected:font-normal data-selected:text-default"
				>
					{item.label}
				</Select.Item>
			{/each}
		</Select.Viewport>
	</Select.Content>
</Select.Root>
