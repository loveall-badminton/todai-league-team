<script module lang="ts">
	import { defineMeta } from '@storybook/sveltekit';
	import { expect } from 'storybook/test';
	import type { PendingScore } from './pendingScores';
	import RefereeSendStatus from './RefereeSendStatus.svelte';

	// 送れずに端末に貯まった記録と、取りやめた記録の知らせ
	const { Story } = defineMeta({
		title: 'Screens/Referee/Send status',
		component: RefereeSendStatus,
		globals: { viewport: { value: 'iphoneSe', isRotated: false } }
	});

	function items(labels: string[]): PendingScore[] {
		return labels.map((label, i) => ({
			key: `00000000-0000-4000-8000-00000000000${i}`,
			label,
			observedSeqNo: 10 + i,
			at: '2026-12-01T10:00:00.000Z',
			attempted: i === 0,
			action: { type: 'rally_won', side: 'A' }
		}));
	}

	function queue(status: 'sending' | 'waiting', labels: string[]) {
		return {
			items: items(labels),
			status,
			showStatus: true,
			retry: () => {},
			discard: async () => {}
		};
	}
</script>

<Story
	name="Waiting to send"
	args={{
		queue: queue('waiting', ['東大赤門クラブ 得点', '東大赤門クラブ 得点', '本郷シャトルズ 得点'])
	}}
	play={async ({ canvas }) => {
		await expect(canvas.getByText(/未送信の記録があります（3 件）/)).toBeVisible();
	}}
/>

<Story name="Sending slowly" args={{ queue: queue('sending', ['東大赤門クラブ 得点']) }} />

<!-- 取り消しの送信待ちで、次の操作を重ねられない。すぐ終わる送信でも理由を出す -->
<Story
	name="Blocked until sent"
	args={{
		queue: { ...queue('sending', ['取り消し']), showStatus: false },
		blocked: true
	}}
	play={async ({ canvas }) => {
		await expect(canvas.getByText(/送り終わると操作できます/)).toBeVisible();
	}}
/>

<Story
	name="Dropped after a conflict"
	args={{
		queue: { ...queue('waiting', []), showStatus: false },
		dropped: {
			count: 4,
			reason: 'ほかの端末で先に記録されていました'
		},
		ondismiss: () => {}
	}}
/>
