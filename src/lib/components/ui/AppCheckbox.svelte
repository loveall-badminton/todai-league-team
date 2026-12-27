<!--
@component
チェックボックス(bits-ui の Checkbox)。label を渡すと横に文字を出す。
-->
<script lang="ts">
	import { Checkbox } from 'bits-ui';
	import { Check } from '@lucide/svelte';
	import { cn } from '#lib/utils/cn.ts';

	let {
		name,
		value = 'on',
		checked = $bindable(false),
		disabled = false,
		label,
		variant = 'default',
		labelClass = '',
		class: className = '',
		onCheckedChange
	}: {
		name?: string;
		value?: string;
		checked?: boolean;
		disabled?: boolean;
		label?: string;
		/** danger は棄権など、選ぶと影響が大きい項目 */
		variant?: 'default' | 'danger';
		labelClass?: string;
		class?: string;
		onCheckedChange?: () => void;
	} = $props();

	const variantStyles = {
		default: {
			uncheckedBox: 'border-zinc-300 bg-surface',
			checkedBox: 'border-zinc-950 bg-zinc-950',
			label: 'text-zinc-700'
		},
		danger: {
			uncheckedBox: 'border-danger-border bg-surface',
			checkedBox: 'border-danger-solid bg-danger-solid',
			label: 'text-danger'
		}
	} as const;
</script>

<Checkbox.Root
	{name}
	{value}
	bind:checked
	{disabled}
	onCheckedChange={() => onCheckedChange?.()}
	class={cn('flex items-center gap-2', className)}
>
	<div
		class={cn(
			'flex size-4 shrink-0 items-center justify-center rounded-control border',
			checked ? variantStyles[variant].checkedBox : variantStyles[variant].uncheckedBox,
			disabled && 'opacity-50'
		)}
	>
		{#if checked}
			<Check class="size-3 text-zinc-50" />
		{/if}
	</div>
	{#if label}
		<span class={cn('text-sm', variantStyles[variant].label, disabled && 'opacity-50', labelClass)}
			>{label}</span
		>
	{/if}
</Checkbox.Root>
