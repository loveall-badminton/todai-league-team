<!--
@component
入力欄。aria-invalid を渡すと赤い枠になる。
-->
<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';
	import { cn } from '#lib/utils/cn.ts';

	let {
		class: className = '',
		value = $bindable(),
		'aria-invalid': ariaInvalid,
		...restProps
	}: HTMLInputAttributes = $props();

	const invalid = $derived(ariaInvalid === true || ariaInvalid === 'true');
</script>

<input
	class={cn(
		'w-full rounded-element border bg-white px-3 py-2.5 text-sm outline-none focus:ring-2',
		invalid ? 'border-danger-solid focus:ring-danger-solid' : 'border-border focus:ring-zinc-950',
		className
	)}
	bind:value
	aria-invalid={ariaInvalid}
	{...restProps}
/>
