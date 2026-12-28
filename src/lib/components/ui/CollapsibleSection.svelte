<!--
@component
ふだんは閉じておく中身。見出しを押すと開く。ブラウザの `<details>` / `<summary>` で、開け閉めは高さを伸び縮みさせて見せる。
-->
<script lang="ts">
	import { tick } from 'svelte';
	import { prefersReducedMotion } from 'svelte/motion';
	import { cn } from '#lib/utils/cn.ts';
	import { ChevronDown } from '@lucide/svelte';

	let {
		title,
		class: className = '',
		children
	}: {
		title: string;
		class?: string;
		children?: import('svelte').Snippet;
	} = $props();

	// open は <details> の open 属性(中身が描かれるか)、expanded は中身の高さの向き。
	// 開くときは open を付けてから高さを伸ばし、閉じるときは縮め終えてから open を外す
	let open = $state(false);
	let expanded = $state(false);
	let body: HTMLDivElement | undefined = $state();
	let closeTimer: ReturnType<typeof setTimeout> | undefined;

	// 高さの伸び縮みにかかる時間(ms)。CSS が効いていないなどで 0 のときは待たずに閉じる
	function transitionMs() {
		if (!body) return 0;
		return parseFloat(getComputedStyle(body).transitionDuration) * 1000 || 0;
	}

	function finishClosing() {
		clearTimeout(closeTimer);
		if (!expanded) open = false;
	}

	async function handleSummaryClick(event: MouseEvent) {
		event.preventDefault();
		if (prefersReducedMotion.current) {
			open = !expanded;
			expanded = open;
			return;
		}
		if (expanded) {
			expanded = false;
			const ms = transitionMs();
			if (ms === 0) finishClosing();
			// transitionend が来なかったときのため
			else closeTimer = setTimeout(finishClosing, ms + 100);
			return;
		}
		clearTimeout(closeTimer);
		open = true;
		await tick();
		// 高さ 0 の状態を一度描かせてから伸ばす
		requestAnimationFrame(() => (expanded = true));
	}

	function handleTransitionEnd(event: TransitionEvent) {
		if (event.target !== event.currentTarget || event.propertyName !== 'grid-template-rows') return;
		finishClosing();
	}

	// ページ内検索などでブラウザが開け閉めしたときは、そのまま合わせる
	function handleToggle(event: Event) {
		const details = event.currentTarget as HTMLDetailsElement;
		if (details.open !== open) {
			open = details.open;
			expanded = details.open;
		}
	}
</script>

<details {open} ontoggle={handleToggle}>
	<summary
		onclick={handleSummaryClick}
		class={cn(
			'flex w-full cursor-pointer list-none items-center justify-between px-5 py-3 text-sm font-normal text-zinc-700 hover:bg-zinc-100 [&::-webkit-details-marker]:hidden',
			className
		)}
	>
		{title}
		<ChevronDown
			class={cn(
				'size-4 shrink-0 text-muted transition-transform duration-200 motion-reduce:transition-none',
				expanded && 'rotate-180'
			)}
			aria-hidden="true"
		/>
	</summary>
	<div
		bind:this={body}
		ontransitionend={handleTransitionEnd}
		class={cn(
			'grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none',
			expanded ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
		)}
	>
		<div class="min-h-0 overflow-hidden">
			<div class="px-5 py-4">
				{@render children?.()}
			</div>
		</div>
	</div>
</details>
