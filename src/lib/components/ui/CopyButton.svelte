<!--
@component
文字列をクリップボードにコピーするボタン。
-->
<script lang="ts">
	import { cn } from '#lib/utils/cn.ts';
	import { Check, Clipboard } from '@lucide/svelte';
	import { onDestroy } from 'svelte';

	let { text, class: className = '' }: { text: string; class?: string } = $props();

	let copied = $state(false);
	let timer: ReturnType<typeof setTimeout> | null = null;

	async function copy() {
		try {
			await navigator.clipboard.writeText(text);
			copied = true;
			if (timer) clearTimeout(timer);
			timer = setTimeout(() => {
				copied = false;
				timer = null;
			}, 1500);
		} catch {
			// Permission denied or non-HTTPS — ignore silently
		}
	}

	onDestroy(() => {
		if (timer) clearTimeout(timer);
	});
</script>

<button
	type="button"
	onclick={copy}
	title="クリップボードにコピー"
	class={cn(
		'inline-flex items-center justify-center rounded-control p-1.5 text-muted transition-colors hover:bg-zinc-100 hover:text-muted-emphasis',
		copied && 'text-success',
		className
	)}
>
	{#if copied}
		<Check class="size-4" />
	{:else}
		<Clipboard class="size-4" />
	{/if}
</button>
