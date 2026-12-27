<script lang="ts">
	import GitHub from '#lib/icons/github.svelte';
	import { cn } from '#lib/utils/cn.ts';

	const year = new Date().getFullYear();

	let { class: className }: { class?: string } = $props();
</script>

<footer
	class={cn(
		'@container border-t border-border bg-surface p-4 text-xs text-muted-foreground',
		className
	)}
>
	<div
		class="mx-auto flex max-w-7xl flex-col items-center justify-center gap-3 @sm:flex-row @sm:gap-4"
	>
		<p class="flex flex-col flex-wrap items-center justify-center gap-x-1.5 gap-y-1 @sm:flex-row">
			<span>
				&copy; {year} LOVE ALL
			</span>

			<span class="hidden text-muted-foreground/75 select-none @sm:inline" aria-hidden="true"
				>·</span
			>

			<span>
				Licensed under
				<a
					href="https://opensource.org/license/mit"
					target="_blank"
					rel="noreferrer"
					class="text-default underline-offset-4 hover:underline"
				>
					MIT License
				</a>
			</span>
		</p>

		<a
			href="https://github.com/loveall-badminton/todai-league-team"
			target="_blank"
			rel="noreferrer"
			aria-label="GitHub リポジトリ"
			class="inline-flex items-center justify-center text-muted-foreground transition-colors hover:text-default"
		>
			<GitHub class="size-4" aria-hidden="true" />
		</a>
	</div>
</footer>
