<!--
@component
何もないときの表示。
-->
<script lang="ts">
	import PhraseText from './PhraseText.svelte';
	import type { Snippet } from 'svelte';

	let { message, children }: { message: string; children?: Snippet } = $props();
</script>

<div
	class="rounded-element border border-dashed border-zinc-300 bg-surface py-12 text-center text-sm text-muted-foreground"
>
	{#if children}
		{@render children()}
	{/if}
	<p><PhraseText text={message} /></p>
</div>
