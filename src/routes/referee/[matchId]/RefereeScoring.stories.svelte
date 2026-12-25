<script module lang="ts">
	import { defineMeta } from '@storybook/sveltekit';
	import { expect, fn, userEvent, within } from 'storybook/test';
	import CourtSideToggle from '#lib/components/CourtSideToggle.svelte';
	import { doublesPlayers, midGame } from '../../../stories/fixtures/match';
	import RefereeCourtDiagram from './RefereeCourtDiagram.svelte';
	import RefereeScoreCard from './RefereeScoreCard.svelte';

	// 審判画面の得点まわり。第 1 ゲーム 9-6、A のサーブ(点の流れは本物の点数計算で作ったもの)
	const { Story } = defineMeta({
		title: 'Screens/Referee/Scoring',
		component: RefereeScoreCard,
		globals: { viewport: { value: 'iphoneSe', isRotated: false } },
		args: {
			name: '山田 太郎 / 佐藤 健',
			teamName: '東大赤門クラブ',
			score: 9,
			accent: 'pink',
			serviceActive: true,
			disabled: false,
			onscore: fn()
		}
	});

	const state = midGame.state;
	const game = state.games[0];
	const left = doublesPlayers.filter((p) => p.side === 'A');
	const right = doublesPlayers.filter((p) => p.side === 'B');
	const names = (side: 'A' | 'B') =>
		doublesPlayers
			.filter((p) => p.side === side)
			.map((p) => p.name)
			.join(' / ');
</script>

<Story
	name="Score card"
	play={async ({ args, canvas }) => {
		// マウスのクリックはすぐ 1 点(タッチは長押し。LongPressButton の見本を参照)
		await userEvent.click(canvas.getByRole('button', { name: '+1' }));
		await expect(args.onscore).toHaveBeenCalledOnce();
	}}
>
	{#snippet template(args)}
		<div class="w-44">
			<RefereeScoreCard
				name={args.name}
				teamName={args.teamName}
				score={args.score}
				accent={args.accent}
				serviceActive={args.serviceActive}
				disabled={args.disabled}
				onscore={args.onscore}
			/>
		</div>
	{/snippet}
</Story>

<Story
	name="Scoring area"
	play={async ({ canvas }) => {
		const cards = canvas.getAllByRole('button', { name: '+1' });
		await expect(cards).toHaveLength(2);
		await expect(within(canvas.getByTestId('court')).getByText('山田 太郎')).toBeInTheDocument();
	}}
>
	{#snippet template(args)}
		<div class="space-y-3">
			<div data-testid="court">
				<RefereeCourtDiagram
					service={state.service}
					sideAIsLeft
					leftAccent="pink"
					rightAccent="cyan"
					leftSidePlayers={left}
					rightSidePlayers={right}
					players={doublesPlayers}
				/>
			</div>
			<div class="grid grid-cols-2 gap-3">
				<RefereeScoreCard
					name={names('A')}
					teamName={left[0].teamName}
					score={game.score.A}
					accent="pink"
					serviceActive={state.service?.servingSide === 'A'}
					disabled={false}
					onscore={args.onscore}
				/>
				<RefereeScoreCard
					name={names('B')}
					teamName={right[0].teamName}
					score={game.score.B}
					accent="cyan"
					serviceActive={state.service?.servingSide === 'B'}
					disabled={false}
					onscore={args.onscore}
				/>
			</div>
			<CourtSideToggle />
		</div>
	{/snippet}
</Story>

<Story name="Sending (buttons locked)" args={{ disabled: true }}>
	{#snippet template(args)}
		<div class="grid grid-cols-2 gap-3">
			<RefereeScoreCard
				name={names('A')}
				teamName={left[0].teamName}
				score={9}
				accent="pink"
				serviceActive
				disabled={args.disabled}
				onscore={args.onscore}
			/>
			<RefereeScoreCard
				name={names('B')}
				teamName={right[0].teamName}
				score={6}
				accent="cyan"
				serviceActive={false}
				disabled={args.disabled}
				onscore={args.onscore}
			/>
		</div>
	{/snippet}
</Story>
