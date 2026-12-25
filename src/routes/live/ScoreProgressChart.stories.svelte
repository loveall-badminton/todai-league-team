<script module lang="ts">
	import { defineMeta } from '@storybook/sveltekit';
	import { finishedMatch } from '../../stories/fixtures/match';
	import ScoreProgressChart from './ScoreProgressChart.svelte';

	// ライブの対戦の画面のスコア推移のグラフ。点の流れは本物の点数計算で作ったもの
	const points = finishedMatch.events
		.filter((e) => e.eventType === 'rally_won')
		.map((e) => ({
			gameNo:
				finishedMatch.events.filter((g) => g.eventType === 'game_started' && g.seqNo < e.seqNo)
					.length + 1,
			scoreA: e.scoreAAfter ?? 0,
			scoreB: e.scoreBAfter ?? 0
		}));

	const { Story } = defineMeta({
		title: 'Screens/Live/ScoreProgressChart',
		component: ScoreProgressChart,
		globals: { viewport: { value: 'iphoneSe', isRotated: false } },
		args: { points, nameA: '赤門クラブ', nameB: '本郷シャトルズ' }
	});
</script>

<Story name="Two games" />

<Story name="First game only" args={{ points: points.filter((p) => p.gameNo === 1) }} />
