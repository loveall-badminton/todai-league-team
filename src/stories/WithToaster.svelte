<!-- Storybook の見本を包み、トースト(svelte-sonner)を出せるようにする。
	ツールバーで選んだ明るさ(globals.theme)も html に写す(.storybook/preview.ts) -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { Toaster } from 'svelte-sonner';
	import { applyThemePreference, type ThemePreference } from '#lib/theme/theme.svelte.ts';

	let { children, theme }: { children: Snippet; theme: ThemePreference } = $props();

	function themeOnRoot() {
		applyThemePreference(document.documentElement, theme);
	}
</script>

<div style="display: contents" {@attach themeOnRoot}>
	{@render children()}
</div>
<Toaster richColors position="bottom-right" {theme} />
