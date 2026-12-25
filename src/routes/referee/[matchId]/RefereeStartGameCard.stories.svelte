<script module lang="ts">
	import { defineMeta } from '@storybook/sveltekit';
	import { fn } from 'storybook/test';
	import { doublesPlayers } from '../../../stories/fixtures/match';
	import RefereeStartGameCard from './RefereeStartGameCard.svelte';

	// 審判画面の試合開始。1st サーバーとレシーバーを選び、エンドを入れ替えられる
	const left = doublesPlayers.filter((p) => p.side === 'A');
	const right = doublesPlayers.filter((p) => p.side === 'B');
	const items = (players: typeof doublesPlayers) =>
		players.map((p) => ({ value: p.id, label: p.name }));

	const { Story } = defineMeta({
		title: 'Screens/Referee/StartGameCard',
		component: RefereeStartGameCard,
		globals: { viewport: { value: 'iphoneSe', isRotated: false } },
		args: {
			status: 'scheduled',
			currentGameNo: 1,
			serverItems: items(doublesPlayers),
			receiverItems: items(doublesPlayers),
			leftTeamName: '赤門クラブ',
			rightTeamName: '本郷シャトルズ',
			leftPlayers: left.map((p) => p.name),
			rightPlayers: right.map((p) => p.name),
			accentLeft: 'pink',
			accentRight: 'cyan',
			onchangeends: fn(),
			onresult: fn()
		}
	});
</script>

<Story name="Match start" />

<Story name="Next game" args={{ status: 'interval', currentGameNo: 2 }} />
