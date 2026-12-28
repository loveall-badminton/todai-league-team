<!--
@component
チェックボックス。ブラウザの `<input type="checkbox">` に見た目だけを付けたもの。label を渡すと横に文字を出す。
-->
<script lang="ts">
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
		onCheckedChange?: (checked: boolean) => void;
	} = $props();

	const variantStyles = {
		default: {
			box: 'border-zinc-300 checked:border-zinc-950 checked:bg-zinc-950',
			label: 'text-zinc-700'
		},
		danger: {
			box: 'border-danger-border checked:border-danger-solid checked:bg-danger-solid',
			label: 'text-danger'
		}
	} as const;
</script>

<label
	class={cn(
		'inline-flex items-center gap-2',
		disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer',
		className
	)}
>
	<span class="relative flex size-4 shrink-0">
		<input
			type="checkbox"
			{name}
			{value}
			bind:checked
			{disabled}
			onchange={() => onCheckedChange?.(checked)}
			class={cn(
				'peer size-4 shrink-0 cursor-[inherit] appearance-none rounded-control border bg-surface',
				variantStyles[variant].box
			)}
		/>
		<Check
			class="pointer-events-none absolute inset-0 m-auto hidden size-3 text-zinc-50 peer-checked:block"
			aria-hidden="true"
		/>
	</span>
	{#if label}
		<span class={cn('text-sm', variantStyles[variant].label, labelClass)}>{label}</span>
	{/if}
</label>
