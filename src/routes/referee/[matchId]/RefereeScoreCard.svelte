<script lang="ts">
	import Card from '#lib/components/ui/Card.svelte';
	import LongPressButton from '#lib/components/ui/LongPressButton.svelte';
	import { cn } from '#lib/utils/cn.ts';
	import { toast } from 'svelte-sonner';
	import { popOnChange } from '#lib/attachments/changeFeedback.ts';

	// 片側の得点と、長押しで 1 点を記録するボタン。サーブ側は枠で示す。
	let {
		name,
		teamName,
		score,
		accent,
		serviceActive,
		disabled,
		onscore
	}: {
		name: string;
		teamName: string | null | undefined;
		score: number;
		accent: 'pink' | 'cyan';
		serviceActive: boolean;
		disabled: boolean;
		onscore: () => void;
	} = $props();
</script>

<Card
	class={cn(
		serviceActive && [
			'border-2',
			accent === 'pink' ? 'border-court-a-solid' : 'border-court-b-solid'
		]
	)}
	innerClass="flex flex-col h-full"
>
	<p class="grow text-sm font-normal text-muted-foreground">{name}</p>
	{#if teamName}
		<p class="text-xs text-muted">{teamName}</p>
	{/if}
	<p class="mt-1 text-5xl leading-none font-bold tabular-nums sm:text-7xl">
		<!-- 点が入ったら数字を一瞬弾ませる -->
		<span class="inline-block origin-bottom-left" {@attach popOnChange(score)}>{score}</span>
	</p>
	<div class="mt-4">
		<LongPressButton
			type="button"
			class={cn(
				'h-20 w-full rounded-container text-2xl font-bold text-white active:scale-95 disabled:bg-zinc-200 disabled:text-muted',
				accent === 'pink'
					? 'bg-court-a-solid hover:brightness-95'
					: 'bg-court-b-solid hover:brightness-95'
			)}
			{disabled}
			onclick={onscore}
			onLongPress={onscore}
			onShortPress={() => toast.info('得点を記録するには長押ししてください')}
		>
			+1
		</LongPressButton>
	</div>
</Card>
