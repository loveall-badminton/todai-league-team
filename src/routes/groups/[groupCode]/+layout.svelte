<script lang="ts">
	import type { Snippet } from 'svelte';
	import { page } from '$app/state';

	let { children }: { children: Snippet } = $props();
</script>

<!-- 画面は開いたときの groupCode でクエリと購読を始める。別のリーグへ移ったら作り直す -->
{#key page.params.groupCode}
	{@render children()}
{/key}
