<!--
@component
ふだんは閉じておく中身。見出しを押すと開く。ブラウザの `<details>` / `<summary>` で、開け閉めは高さを伸び縮みさせて見せる。
-->
<script module lang="ts">
	import { defineMachine, type Transitions } from '#lib/stateMachine/machine.ts';

	/**
	 * closed: 閉じている / opening: 中身を描いたが、まだ高さ 0 / open: 開いている /
	 * closing: 高さを縮めている(縮め終わったら閉じる)
	 */
	type Phase = 'closed' | 'opening' | 'open' | 'closing';
	/**
	 * press: 見出しを押した / expand: 高さ 0 を描いたので伸ばす / finish: 縮め終わった /
	 * show・hide: 動きなしで開く・閉じる(動きを減らす設定、ページ内検索などでブラウザが開け閉めしたとき)
	 */
	type PhaseEvent = 'press' | 'expand' | 'finish' | 'show' | 'hide';

	export const collapsibleMachine = defineMachine('collapsible', {
		closed: { press: 'opening', show: 'open', hide: 'closed' },
		opening: { press: 'opening', expand: 'open', show: 'open', hide: 'closed' },
		open: { press: 'closing', show: 'open', hide: 'closed' },
		// 縮めている途中に押したら、開き直す
		closing: { press: 'opening', finish: 'closed', show: 'open', hide: 'closed' }
	} satisfies Transitions<Phase, PhaseEvent>);
</script>

<script lang="ts">
	import { tick } from 'svelte';
	import { prefersReducedMotion } from 'svelte/motion';
	import { cn } from '#lib/utils/cn.ts';
	import { MachineState } from '#lib/stateMachine/machineState.svelte.ts';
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

	let body: HTMLDivElement | undefined = $state();
	let closeTimer: ReturnType<typeof setTimeout> | undefined;

	const phase = new MachineState(collapsibleMachine, 'closed', {
		states: {
			opening: { enter: () => void expandAfterPaint() },
			closing: {
				enter() {
					const ms = transitionMs();
					if (ms === 0) phase.send('finish');
					// transitionend が来なかったときのため
					else closeTimer = setTimeout(() => phase.send('finish'), ms + 100);
				},
				exit: () => clearTimeout(closeTimer)
			}
		}
	});
	// open は <details> の open 属性(中身が描かれるか)、expanded は中身の高さの向き
	let open = $derived(!phase.is('closed'));
	let expanded = $derived(phase.is('open'));

	// 高さの伸び縮みにかかる時間(ms)。CSS が効いていないなどで 0 のときは待たずに閉じる
	function transitionMs() {
		if (!body) return 0;
		return parseFloat(getComputedStyle(body).transitionDuration) * 1000 || 0;
	}

	async function expandAfterPaint() {
		await tick();
		// 高さ 0 の状態を一度描かせてから伸ばす
		requestAnimationFrame(() => phase.send('expand'));
	}

	function handleSummaryClick(event: MouseEvent) {
		event.preventDefault();
		if (prefersReducedMotion.current) phase.send(expanded ? 'hide' : 'show');
		else phase.send('press');
	}

	function handleTransitionEnd(event: TransitionEvent) {
		if (event.target !== event.currentTarget || event.propertyName !== 'grid-template-rows') return;
		phase.send('finish');
	}

	// ページ内検索などでブラウザが開け閉めしたときは、そのまま合わせる
	function handleToggle(event: Event) {
		const details = event.currentTarget as HTMLDetailsElement;
		if (details.open !== open) phase.send(details.open ? 'show' : 'hide');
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
