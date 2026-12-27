<!--
@component
読み込み中の形だけの表示。line は文字の行、block はグラフや数字の塊。
まとまりの外側には role="status" と aria-label="読み込み中" を付ける(読み上げで伝わるように)。
-->
<script lang="ts">
	import { cn } from '#lib/utils/cn.ts';

	let {
		shape = 'line',
		class: className = '',
		style
	}: {
		/** line: 文字の行(丸い端)、block: 塊(グラフ、得点など) */
		shape?: 'line' | 'block';
		/** 大きさ(h-3 w-24 など) */
		class?: string;
		style?: string;
	} = $props();
</script>

<div
	aria-hidden="true"
	class={cn(
		'motion-safe:animate-pulse',
		shape === 'line' ? 'rounded-full bg-zinc-200' : 'rounded-control bg-zinc-100',
		className
	)}
	{style}
></div>
