<script lang="ts">
	import { Button } from 'bits-ui';
	import { LoaderCircle } from '@lucide/svelte';
	import type { ComponentProps } from 'svelte';
	import { buttonStyles, type ButtonSize, type ButtonVariant } from './buttonStyles';
	import { cn } from '#lib/utils/cn.ts';

	let {
		variant = 'primary',
		size = 'md',
		loading = false,
		disabled = false,
		class: className = '',
		children,
		...restProps
	}: ComponentProps<typeof Button.Root> & {
		variant?: ButtonVariant;
		size?: ButtonSize;
		loading?: boolean;
		disabled?: boolean;
	} = $props();
</script>

<Button.Root
	class={cn(buttonStyles({ variant, size }), className)}
	disabled={loading || disabled}
	aria-busy={loading || undefined}
	{...restProps}
>
	{#if loading}
		<LoaderCircle class="h-4 w-4 animate-spin" />
	{/if}
	{@render children?.()}
</Button.Root>
