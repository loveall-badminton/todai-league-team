<!--
@component
複数行の入力欄。aria-invalid を渡すと赤い枠になる(AppInput と同じ)。
-->
<script lang="ts">
	import type { HTMLTextareaAttributes } from 'svelte/elements';
	import { cn } from '#lib/utils/cn.ts';

	let {
		class: className = '',
		value = $bindable(''),
		'aria-invalid': ariaInvalid,
		...restProps
	}: HTMLTextareaAttributes = $props();

	const invalid = $derived(ariaInvalid === true || ariaInvalid === 'true');
</script>

<textarea
	class={cn(
		'w-full rounded-element border bg-surface px-3 py-2.5 text-sm outline-none focus:ring-2',
		invalid ? 'border-danger-solid focus:ring-danger-solid' : 'border-border focus:ring-focus',
		className
	)}
	aria-invalid={ariaInvalid}
	bind:value
	{...restProps}></textarea>
