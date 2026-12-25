<!-- Storybook の見本を包み、トースト(svelte-sonner)を出せるようにする(.storybook/preview.ts) -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { Toaster } from 'svelte-sonner';

	let { children }: { children: Snippet } = $props();
</script>

{@render children()}
<Toaster richColors position="bottom-right" />
