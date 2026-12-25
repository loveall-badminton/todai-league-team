<!--
	押すと別の画面に移る、カード型の行。一覧の1件を表す。
	href は呼び出し側で resolve() したものを渡す。
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { cn } from '#lib/utils/cn.ts';
	import { linkCardStyles, type LinkCardTone } from './linkCardStyles';

	let {
		href,
		tone = 'neutral',
		class: className = '',
		children
	}: {
		/** 行き先。呼び出し側で resolve() したものを渡す */
		href: string;
		/** warning は運営の対応待ち、success は済んだもの。ふつうは neutral */
		tone?: LinkCardTone;
		class?: string;
		children: Snippet;
	} = $props();
</script>

<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- 呼び出し側で resolve() 済み -->
<a {href} data-sveltekit-preload-data="tap" class={cn(linkCardStyles({ tone }), className)}>
	{@render children()}
</a>
