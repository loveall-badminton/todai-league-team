<script module lang="ts">
	import { defineMeta } from '@storybook/sveltekit';
	import { expect } from 'storybook/test';
	import { doublesPlayers, finishedMatch, midGame } from '../../../stories/fixtures/match';
	import RefereeScoresheet from './RefereeScoresheet.svelte';

	// 紙のスコアシートと同じ並びの得点記録。点の流れは本物の点数計算で作ったもの
	const { Story } = defineMeta({
		title: 'Screens/Referee/Scoresheet',
		component: RefereeScoresheet,
		globals: { viewport: { value: 'iphoneSe', isRotated: false } }
	});
</script>

<Story
	name="Finished match"
	args={{ events: finishedMatch.events, games: finishedMatch.state.games, players: doublesPlayers }}
	play={async ({ canvas }) => {
		await expect(canvas.getAllByText('山田 太郎').length).toBeGreaterThan(0);
	}}
/>

<Story
	name="During the first game"
	args={{ events: midGame.events, games: midGame.state.games, players: doublesPlayers }}
/>

<Story name="Nothing recorded" args={{ events: [], games: [], players: doublesPlayers }} />
