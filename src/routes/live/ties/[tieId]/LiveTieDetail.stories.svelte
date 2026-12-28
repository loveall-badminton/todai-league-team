<script module lang="ts">
	import { defineMeta } from '@storybook/sveltekit';
	import { expect, userEvent } from 'storybook/test';
	import type { TiePageData } from '#lib/server/services/liveBoardService.ts';
	import AppButton from '#lib/components/ui/AppButton.svelte';
	import LiveTieDetail from './LiveTieDetail.svelte';

	type TieRubber = TiePageData['rubbers'][number];

	// 観戦の対戦詳細。ボタンで種目を1つずつ終わらせると、勝った側から紙吹雪が出る。
	// 3勝目が決まると、対抗戦の勝ちの紙吹雪も出る
	const { Story } = defineMeta({
		title: 'Screens/Live/Tie detail',
		component: LiveTieDetail,
		globals: { viewport: { value: 'iphoneSe', isRotated: false } }
	});

	const tie: TiePageData['tie'] = {
		id: 'tie-a01',
		phase: 'group_a',
		tieCode: 'A01',
		status: 'playing',
		teamAId: 'team-1',
		teamBId: 'team-2',
		teamAName: '赤門クラブ',
		teamBName: '駒場シャトルズ',
		teamScoreA: 0,
		teamScoreB: 0,
		venue: 'first_gym',
		courtBlockCode: '1',
		scheduledStartAt: '09:00'
	};

	const codes = ['WD1', 'XD1', 'MD3', 'MD2', 'MD1'] as const;
	const players: Array<[string, string]> = [
		['田中 花子 / 鈴木 愛', '高橋 美咲 / 伊藤 彩'],
		['山田 太郎 / 佐藤 由美', '中村 健 / 小林 結衣'],
		['加藤 翔 / 吉田 大輝', '山本 蓮 / 松本 陸'],
		['井上 拓海 / 木村 悠', '林 大和 / 清水 湊'],
		['斎藤 陽太 / 山口 颯', '森 樹 / 池田 蒼']
	];

	// 勝った側ごとの得点。A は 21-15 / 21-18、B は 15-21 / 18-21
	function rubber(i: number, winner: 'A' | 'B' | null): TieRubber {
		const finished = winner !== null;
		const games = finished
			? [
					{ gameNo: 1, scoreA: winner === 'A' ? 21 : 15, scoreB: winner === 'A' ? 15 : 21 },
					{ gameNo: 2, scoreA: winner === 'A' ? 21 : 18, scoreB: winner === 'A' ? 18 : 21 }
				].map((g) => ({ ...g, winnerSide: winner }))
			: [];
		return {
			id: `rubber-${i}`,
			code: codes[i],
			matchId: `match-${i}`,
			status: finished ? 'finished' : 'scheduled',
			matchStatus: finished ? 'finished' : 'scheduled',
			lastSeqNo: finished ? 78 : 0,
			winnerSide: winner,
			sideAPlayers: players[i][0],
			sideBPlayers: players[i][1],
			gamesScore: finished ? (winner === 'A' ? '2-0' : '0-2') : null,
			pointScore: null,
			gameDetails: games
		};
	}

	// A, B, A, A の順に勝つ。4つ目で A の3勝目が決まる
	const order: Array<'A' | 'B'> = ['A', 'B', 'A', 'A', 'B'];
	const progression = { current: null };
</script>

<script lang="ts">
	let finishedCount = $state(0);
	let rubbers = $derived(codes.map((_, i) => rubber(i, i < finishedCount ? order[i] : null)));
</script>

<Story
	name="Confetti when a rubber ends"
	play={async ({ canvas, canvasElement }) => {
		const next = canvas.getByRole('button', { name: '次の種目を終える' });
		for (let i = 0; i < 4; i++) await userEvent.click(next);
		// チームの勝ち数は、終わった種目から数える(3勝目で対抗戦の紙吹雪も出る)
		await expect(canvasElement.textContent).toContain('3–1');
	}}
>
	{#snippet template()}
		<div class="space-y-3">
			<div class="flex gap-2">
				<AppButton
					variant="secondary"
					size="sm"
					disabled={finishedCount >= codes.length}
					onclick={() => finishedCount++}
				>
					次の種目を終える
				</AppButton>
				<AppButton variant="ghost" size="sm" onclick={() => (finishedCount = 0)}>
					最初に戻す
				</AppButton>
			</div>
			<LiveTieDetail {tie} {rubbers} progressionQuery={progression} />
		</div>
	{/snippet}
</Story>
