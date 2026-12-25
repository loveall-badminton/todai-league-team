<!--
@component
文字列をクリップボードにコピーするボタン。コピーできたかを印と読み上げで伝え、失敗時はトーストで知らせる。
-->
<script lang="ts">
	import { cn } from '#lib/utils/cn.ts';
	import { Check, Clipboard } from '@lucide/svelte';
	import { onDestroy } from 'svelte';
	import { toast } from 'svelte-sonner';

	let {
		text,
		label = 'クリップボードにコピー',
		class: className = ''
	}: {
		text: string;
		/** 何をコピーするか(読み上げとツールチップ)。例: 「選手名をコピー」 */
		label?: string;
		class?: string;
	} = $props();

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
			// 権限がない、または HTTPS でない
			toast.error('コピーできませんでした。手動で選択してコピーしてください');
		}
	}

	onDestroy(() => {
		if (timer) clearTimeout(timer);
	});
</script>

<button
	type="button"
	onclick={copy}
	title={label}
	aria-label={label}
	class={cn(
		'inline-flex size-9 items-center justify-center rounded-control text-muted transition-colors hover:bg-zinc-100 hover:text-muted-emphasis',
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
<span class="sr-only" aria-live="polite">{copied ? 'コピーしました' : ''}</span>
