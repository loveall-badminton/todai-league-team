<script lang="ts">
	import type { LetCalledInput, MatchStatus } from '#lib/domain/types.ts';
	import { matchMachine } from '#lib/domain/matchStatus.ts';
	import AppInput from '#lib/components/ui/AppInput.svelte';
	import AppSelect from '#lib/components/ui/AppSelect.svelte';
	import Card from '#lib/components/ui/Card.svelte';
	import CollapsibleSection from '#lib/components/ui/CollapsibleSection.svelte';
	import ConfirmDialog from '#lib/components/ui/ConfirmDialog.svelte';
	import type { PendingAction } from './pendingScores';

	let {
		sideAName,
		sideBName,
		record,
		cutoff,
		waiting = false,
		status
	}: {
		sideAName: string;
		sideBName: string;
		/** 今の試合の状態。受け付ける操作だけを出す(matchMachine)。レットは試合中、リタイアは開始後だけ */
		status: MatchStatus;
		/** 得点と同じく端末に貯めて送る操作(レット・棄権・リタイア) */
		record: (action: PendingAction, label: string) => void;
		/** 打ち切り。得点の記録ではないので、すぐ送る */
		cutoff: () => Promise<void>;
		/** 送信待ちの記録がある。打ち切りはサーバーの状態が追いついてから */
		waiting?: boolean;
	} = $props();

	let canLet = $derived(matchMachine.can(status, 'let_called'));
	let canForfeit = $derived(matchMachine.can(status, 'side_forfeited'));
	let canRetire = $derived(matchMachine.can(status, 'side_retired'));
	let canCutoff = $derived(matchMachine.can(status, 'cancel'));

	let letReason: LetCalledInput['reason'] = $state('receiver_not_ready');
	let letNote = $state('');

	const letReasonItems = [
		{ value: 'receiver_not_ready', label: 'レシーバー未準備' },
		{ value: 'both_faulted', label: '双方フォルト' },
		{ value: 'shuttle_caught_on_net', label: 'ネットに引っかかった' },
		{ value: 'shuttle_disintegrated', label: 'シャトル破損' },
		{ value: 'line_judge_unsighted', label: '線審視認不能' },
		{ value: 'unforeseen_situation', label: '予期しない状況' },
		{ value: 'other', label: 'その他' }
	];
</script>

{#if canLet || canForfeit || canRetire || canCutoff}
	<Card flush class="overflow-hidden">
		{#snippet header()}
			<h2 class="text-xs font-normal tracking-tight text-muted">高度な操作</h2>
		{/snippet}
		<div class="divide-y divide-zinc-100">
			{#if canLet}
				<CollapsibleSection title="レット">
					<div class="grid gap-3">
						<AppSelect bind:value={letReason} items={letReasonItems} aria-label="レットの理由" />
						<AppInput bind:value={letNote} placeholder="メモ" aria-label="レットのメモ" />
						<ConfirmDialog
							onConfirm={() =>
								record(
									{ type: 'let_called', reason: letReason, note: letNote || undefined },
									'レット'
								)}
							triggerLabel="記録する"
							triggerVariant="primary"
							triggerFullWidth
							triggerClass="font-bold shadow-sm"
							title="レットを記録しますか？"
							description="スコアは変えずにレットのイベントだけを記録します。"
							confirmLabel="レットを記録する"
						/>
					</div>
				</CollapsibleSection>
			{/if}

			{#if canForfeit}
				<CollapsibleSection title="棄権">
					<div class="grid grid-cols-2 gap-2">
						<ConfirmDialog
							onConfirm={() => record({ type: 'side_forfeited', side: 'A' }, `${sideAName} 棄権`)}
							triggerLabel="{sideAName} 棄権"
							triggerVariant="danger"
							title="{sideAName}を棄権にしますか？"
							description="{sideBName}を勝者として試合を棄権終了にします。"
							confirmLabel="棄権を確定する"
							confirmVariant="danger"
						/>
						<ConfirmDialog
							onConfirm={() => record({ type: 'side_forfeited', side: 'B' }, `${sideBName} 棄権`)}
							triggerLabel="{sideBName} 棄権"
							triggerVariant="danger"
							title="{sideBName}を棄権にしますか？"
							description="{sideAName}を勝者として試合を棄権終了にします。"
							confirmLabel="棄権を確定する"
							confirmVariant="danger"
						/>
					</div>
				</CollapsibleSection>
			{/if}

			{#if canRetire}
				<CollapsibleSection title="リタイア">
					<div class="grid grid-cols-2 gap-2">
						<ConfirmDialog
							onConfirm={() => record({ type: 'side_retired', side: 'A' }, `${sideAName} リタイア`)}
							triggerLabel="{sideAName} リタイア"
							triggerVariant="danger"
							title="{sideAName}をリタイアにしますか？"
							description="{sideBName}を勝者として試合をリタイア終了にします。"
							confirmLabel="リタイアを確定する"
							confirmVariant="danger"
						/>
						<ConfirmDialog
							onConfirm={() => record({ type: 'side_retired', side: 'B' }, `${sideBName} リタイア`)}
							triggerLabel="{sideBName} リタイア"
							triggerVariant="danger"
							title="{sideBName}をリタイアにしますか？"
							description="{sideAName}を勝者として試合をリタイア終了にします。"
							confirmLabel="リタイアを確定する"
							confirmVariant="danger"
						/>
					</div>
				</CollapsibleSection>
			{/if}

			{#if canCutoff}
				<CollapsibleSection title="打ち切り">
					<ConfirmDialog
						onConfirm={cutoff}
						disabled={waiting}
						triggerLabel="打ち切りにする"
						triggerVariant="danger"
						triggerFullWidth
						title="種目を打ち切りますか？"
						description="この種目を打ち切りにします。スコアは記録されますが、勝者なしで終了します。この操作は取り消せません。"
						confirmLabel="打ち切りを確定する"
						confirmVariant="danger"
					/>
				</CollapsibleSection>
			{/if}
		</div>
	</Card>
{/if}
