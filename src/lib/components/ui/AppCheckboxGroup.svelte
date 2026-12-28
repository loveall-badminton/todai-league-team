<!--
@component
いくつでも選べる項目の一覧。ブラウザのチェックボックスを並べ、選んだ値を同じ name で送る。
-->
<script lang="ts">
	import AppCheckbox from './AppCheckbox.svelte';
	import type { SelectItemWithDisabled } from '#lib/types/ui.ts';
	import { cn } from '#lib/utils/cn.ts';

	let {
		name,
		legend,
		value = $bindable([]),
		items,
		class: className = '',
		onValueChange
	}: {
		/** remote form では field.as('select multiple').name を渡す(`key[]/<form id>` の形) */
		name: string;
		/** 一覧の見出し。fieldset の legend になる */
		legend: string;
		value?: string[];
		items: SelectItemWithDisabled[];
		class?: string;
		onValueChange?: (value: string[]) => void;
	} = $props();

	const normalizedItems = $derived(
		Array.from(new Map(items.map((item) => [item.value, item])).values())
	);
	// remote form の配列のフィールドは名前に [] が付く
	const fieldName = $derived(name.includes('[]') ? name : `${name}[]`);

	function toggle(itemValue: string, checked: boolean) {
		value = checked
			? [...value.filter((v) => v !== itemValue), itemValue]
			: value.filter((v) => v !== itemValue);
		onValueChange?.(value);
	}
</script>

<fieldset class={cn('m-0 min-w-0 border-0 p-0', className)}>
	<legend class="mb-1 p-0 text-xs font-normal text-zinc-500">{legend}</legend>
	<div class="flex flex-wrap gap-x-4 gap-y-2">
		{#each normalizedItems as item (item.value)}
			<AppCheckbox
				name={fieldName}
				value={item.value}
				checked={value.includes(item.value)}
				disabled={item.disabled}
				label={item.label}
				onCheckedChange={(checked) => toggle(item.value, checked)}
			/>
		{/each}
	</div>
</fieldset>
