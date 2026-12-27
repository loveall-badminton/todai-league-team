<script module lang="ts">
	import { defineMeta } from '@storybook/sveltekit';
	import { expect, within } from 'storybook/test';
	import { myTeamId, scheduleTies, scheduleTiesAfterLeague } from '../../stories/fixtures/tasks';
	import LiveSchedule from './LiveSchedule.svelte';

	// ライブ画面の進行表。A リーグの途中(終わった対戦、進行中、オーダー待ち、予定)
	const { Story } = defineMeta({
		title: 'Screens/Live/Schedule',
		component: LiveSchedule,
		globals: { viewport: { value: 'iphoneSe', isRotated: false } },
		args: { query: { current: scheduleTies } }
	});
</script>

<Story name="Viewer" />

<!-- チームのアカウントで見たとき: 自分の対戦に印が付く -->
<Story name="Team account" args={{ myTeamId }} />

<!-- 観戦者には運営の手続きを見せない: オーダー待ちも「予定」、結果確認待ちも「終了」 -->
<!-- 段階は日程ではなく大会の流れの順(リーグ戦が先、決勝が最後)に並ぶ -->
<Story
	name="Finals"
	args={{ query: { current: scheduleTiesAfterLeague } }}
	play={async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const headings = canvas.getAllByRole('heading', { level: 3 }).map((h) => h.textContent?.trim());
		await expect(headings).toEqual(['Aリーグ', '準決勝', '3位決定戦', '決勝']);
		await expect(canvas.queryByText('オーダー承認待ち')).toBeNull();
	}}
/>

<Story name="Loading" args={{ query: { current: undefined } }} />
