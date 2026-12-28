<!--
@component
1 つを選ぶ選択欄。ブラウザの `<select>` なので、スマホでは OS の選択画面が開く。
見える `<label>` の中に置くか、`aria-label` を渡す。複数を選ぶときは AppMultipleSelect。
-->
<script lang="ts">
	import { ChevronDown } from '@lucide/svelte';
	import { tick } from 'svelte';
	import type { SelectItem } from '#lib/types/ui.ts';
	import { cn } from '#lib/utils/cn.ts';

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
		'aria-label': ariaLabel = undefined
	}: {
		/** remote form では field.as('select').name を渡す */
		name?: string;
		value?: string;
		/** 値が items にないとき(未選択を含む)に出す文字 */
		placeholder?: string;
		required?: boolean;
		disabled?: boolean;
		items: SelectItem[];
		/** 外側(幅など)に付ける */
		class?: string;
		onValueChange?: (value: string) => void;
		'aria-invalid'?: boolean | 'false' | 'true';
		/** 見える <label> の中に置けないときの名前 */
		'aria-label'?: string;
	} = $props();

	const normalizedItems = $derived(
		Array.from(new Map(items.map((item) => [item.value, item])).values())
	);
	const known = $derived(normalizedItems.some((item) => item.value === value));
	const invalid = $derived(ariaInvalid === true || ariaInvalid === 'true');

	// remote form は送信が終わると form.reset() する。<select> は最初の項目に戻ってしまうので、
	// 選んでいた値に戻す。Svelte のバインディングもリセットを拾うので、その後で入れ直す
	function keepValueOnFormReset(node: HTMLSelectElement) {
		const form = node.form;
		if (!form) return;
		const handleReset = async () => {
			const valueBeforeReset = value;
			await tick();
			await Promise.resolve();
			node.value = valueBeforeReset;
			value = valueBeforeReset;
		};
		form.addEventListener('reset', handleReset, { capture: true });
		return () => form.removeEventListener('reset', handleReset, { capture: true });
	}
</script>

<div class={cn('relative', className)}>
	<select
		{@attach keepValueOnFormReset}
		{name}
		bind:value
		{required}
		{disabled}
		aria-invalid={ariaInvalid}
		aria-label={ariaLabel}
		onchange={() => onValueChange?.(value)}
		class={cn(
			'w-full cursor-pointer appearance-none rounded-element border bg-surface py-2.5 pr-9 pl-3 text-sm focus:ring-2 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50',
			known ? 'text-default' : 'text-muted',
			invalid ? 'border-danger-solid focus:ring-danger-solid' : 'border-border focus:ring-focus'
		)}
	>
		<!-- 値が items にないときは、その値のまま placeholder を出す(送る値は変えない) -->
		{#if !known}
			<option {value} disabled={required && value === ''}>{placeholder}</option>
		{/if}
		{#each normalizedItems as item (item.value)}
			<option value={item.value} class="text-default">{item.label}</option>
		{/each}
	</select>
	<ChevronDown
		class="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-muted"
		aria-hidden="true"
	/>
</div>
