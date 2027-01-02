<script lang="ts">
	import type { Snippet } from 'svelte';
	import { page } from '$app/state';

	let { children }: { children: Snippet } = $props();
</script>

<!-- 画面は開いたときの tieId でクエリと購読を始める。別の対戦へ移ったら作り直す -->
{#key page.params.tieId}
	{@render children()}
{/key}
