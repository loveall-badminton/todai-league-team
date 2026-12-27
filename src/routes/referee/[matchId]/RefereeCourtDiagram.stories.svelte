<script module lang="ts">
	import { defineMeta } from '@storybook/sveltekit';
	import { expect } from 'storybook/test';
	import { doublesPlayers, finishedMatch, midGame } from '../../../stories/fixtures/match';
	import RefereeCourtDiagram from './RefereeCourtDiagram.svelte';

	const sideA = doublesPlayers.filter((p) => p.side === 'A');
	const sideB = doublesPlayers.filter((p) => p.side === 'B');

	// 上から見たコート。サーブの位置と向きは本物の点数計算で進めた状態から出している
	const { Story } = defineMeta({
		title: 'Screens/Referee/CourtDiagram',
		component: RefereeCourtDiagram,
		globals: { viewport: { value: 'iphoneSe', isRotated: false } },
		args: {
			service: midGame.state.service,
			sideAIsLeft: true,
			leftAccent: 'pink',
			rightAccent: 'cyan',
			leftSidePlayers: sideA,
			rightSidePlayers: sideB,
			players: doublesPlayers
		}
	});
</script>

<!-- 第 1 ゲームの途中。A のサーブ -->
<Story
	name="Doubles"
	play={async ({ canvas }) => {
		await expect(canvas.getByRole('img', { name: /コート図/ })).toBeVisible();
	}}
/>

<!-- エンドを入れ替えたあと(B が左) -->
<Story
	name="Ends changed"
	args={{
		sideAIsLeft: false,
		leftAccent: 'cyan',
		rightAccent: 'pink',
		leftSidePlayers: sideB,
		rightSidePlayers: sideA
	}}
/>

<!-- 試合の終わりの状態(B がサーブを持っている場面) -->
<Story name="Other server" args={{ service: finishedMatch.state.service }} />
