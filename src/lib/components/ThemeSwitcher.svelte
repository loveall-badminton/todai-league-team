<!--
	@component
	画面の明るさ(ライト・ダーク・端末に合わせる)を選ぶ。選んだ値はこの端末に保存する。
-->
<script lang="ts">
	import type { Component } from 'svelte';
	import { Monitor, Moon, Sun } from '@lucide/svelte';
	import { theme, type ThemePreference } from '#lib/theme/theme.svelte.ts';
	import { cn } from '#lib/utils/cn.ts';

	let { class: className }: { class?: string } = $props();

	const options = [
		{ value: 'light', label: 'ライト', icon: Sun },
		{ value: 'dark', label: 'ダーク', icon: Moon },
		{ value: 'system', label: '端末に合わせる', icon: Monitor }
	] as const satisfies { value: ThemePreference; label: string; icon: Component }[];
</script>

<div
	role="radiogroup"
	aria-label="画面の明るさ"
	class={cn('flex gap-0.5 rounded-control bg-zinc-100 p-0.5', className)}
>
	{#each options as option (option.value)}
		{const Icon = $derived(option.icon)}
		{const selected = $derived(theme.preference === option.value)}
		<button
			type="button"
			role="radio"
			aria-checked={selected}
			aria-label={option.label}
			title={option.label}
			class={cn(
				'flex flex-1 items-center justify-center rounded-control py-1.5 transition-colors',
				selected ? 'bg-surface text-default shadow-sm' : 'text-muted-foreground hover:text-default'
			)}
			onclick={() => theme.set(option.value)}
		>
			<Icon class="size-4" aria-hidden="true" />
		</button>
	{/each}
</div>
