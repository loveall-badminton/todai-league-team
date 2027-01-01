<script lang="ts">
	import AppButton from '#lib/components/ui/AppButton.svelte';
	import ConfirmDialog from '#lib/components/ui/ConfirmDialog.svelte';
	import Notice from '#lib/components/ui/Notice.svelte';
	import { LoaderCircle, WifiOff } from '@lucide/svelte';
	import type { ScoreQueue } from './scoreQueue.svelte';

	// 送信に時間がかかっている、または送れずに端末に貯まっている記録を知らせる。
	// 貯まった記録は同じ冪等キーで古い順に送るので、二重には記録されない。
	let {
		queue,
		blocked = false,
		dropped = null,
		ondismiss
	}: {
		queue: Pick<ScoreQueue, 'items' | 'status' | 'showStatus' | 'retry' | 'discard'>;
		/** 前の操作の結果がないと次を重ねられず、操作できないでいる(得点の取り消しや試合の開始の送信待ち) */
		blocked?: boolean;
		/** 取りやめた記録の知らせ(ほかの端末の記録と食い違った、サーバーに断られた) */
		dropped?: { count: number; reason: string } | null;
		ondismiss?: () => void;
	} = $props();

	let count = $derived(queue.items.length);
	let what = $derived(count === 1 ? queue.items[0].label : `${count} 件`);
	// 操作できないときは、すぐ終わる送信でも理由を出す(ボタンが黙って押せなくなるのを避ける)
	let visible = $derived(queue.showStatus || (blocked && count > 0));
</script>

{#if dropped}
	<Notice tone="danger">
		<p>{dropped.reason}。未送信の {dropped.count} 件を取りやめました。</p>
		<p class="mt-1">得点を確かめて、入れ直してください。</p>
		{#if ondismiss}
			<AppButton size="sm" variant="secondary" class="mt-2" onclick={ondismiss}>閉じる</AppButton>
		{/if}
	</Notice>
{/if}

{#if visible}
	<div
		role="status"
		aria-live="polite"
		class={queue.status === 'waiting'
			? 'grid gap-2 rounded-element border border-warning-border bg-warning-bg px-3 py-2.5 text-sm text-warning'
			: 'flex items-center gap-2 rounded-element bg-zinc-100 px-3 py-2.5 text-sm text-zinc-700'}
	>
		{#if queue.status === 'waiting'}
			<p class="flex items-center gap-2">
				<WifiOff class="size-4 shrink-0" aria-hidden="true" />
				未送信の記録があります（{what}）
			</p>
			<p class="text-xs">
				得点はこのまま付けられます。通信が戻ると古い順に送り、二重には記録されません。
			</p>
			<div class="flex gap-2">
				<AppButton size="sm" variant="primary" onclick={() => queue.retry()}>今すぐ再送</AppButton>
				<ConfirmDialog
					onConfirm={() => queue.discard()}
					triggerLabel="取りやめる"
					triggerVariant="secondary"
					triggerSize="sm"
					title="未送信の記録を取りやめますか？"
					description={`${count} 件の記録を送らずに消して、最新の得点を読み込みます。`}
					confirmLabel="取りやめる"
					confirmVariant="danger"
				/>
			</div>
		{:else}
			<LoaderCircle class="size-4 shrink-0 motion-safe:animate-spin" aria-hidden="true" />
			<span>
				{blocked ? `送信を待っています（${what}）。送り終わると操作できます` : `送信中…（${what}）`}
			</span>
		{/if}
	</div>
{/if}
