<script lang="ts">
	import AppButton from '#lib/components/ui/AppButton.svelte';
	import { LoaderCircle, WifiOff } from '@lucide/svelte';
	import type { ScoreSender } from './scoreSender.svelte';

	// 送信に時間がかかっている、または送れなかった得点操作を知らせる。
	// 送れなかった操作は同じ冪等キーで送り直すので、二重には記録されない。
	let { sender }: { sender: Pick<ScoreSender, 'pending' | 'showStatus' | 'retry' | 'discard'> } =
		$props();

	let pending = $derived(sender.pending);
</script>

{#if sender.showStatus && pending}
	<div
		role="status"
		aria-live="polite"
		class={pending.status === 'waiting'
			? 'grid gap-2 rounded-element border border-warning-border bg-warning-bg px-3 py-2.5 text-sm text-warning'
			: 'flex items-center gap-2 rounded-element bg-zinc-100 px-3 py-2.5 text-sm text-zinc-700'}
	>
		{#if pending.status === 'sending'}
			<LoaderCircle class="size-4 shrink-0 motion-safe:animate-spin" />
			<span>送信中…（{pending.label}）</span>
		{:else}
			<p class="flex items-center gap-2 font-normal">
				<WifiOff class="size-4 shrink-0" />
				未送信の操作があります（{pending.label}）
			</p>
			<p class="text-xs">
				{pending.gaveUp
					? '送れませんでした。通信を確かめて、再送してください。'
					: `送れなかったので、自動で送り直しています（${pending.attempts}回目まで失敗）。`}
				同じ操作として送るので、二重には記録されません。
			</p>
			<div class="flex gap-2">
				<AppButton size="sm" variant="primary" onclick={() => sender.retry()}>今すぐ再送</AppButton>
				<AppButton size="sm" variant="secondary" onclick={() => sender.discard()}>
					取りやめて最新を読み込む
				</AppButton>
			</div>
		{/if}
	</div>
{/if}
