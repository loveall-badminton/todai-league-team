<script module lang="ts">
	import { defineMeta } from '@storybook/sveltekit';
	import { expect, userEvent, within } from 'storybook/test';
	import { lineupTies, myTeamId, remainingMinFrom10 } from '../../../stories/fixtures/tasks';
	import LineupTasks from './LineupTasks.svelte';

	// チームの「オーダー/審判」画面のオーダー提出。見本の「いま」は 10:00
	const { Story } = defineMeta({
		title: 'Screens/Team/LineupTasks',
		component: LineupTasks,
		globals: { viewport: { value: 'iphoneSe', isRotated: false } },
		args: { ties: lineupTies, myTeamId, remainingMin: remainingMinFrom10 }
	});
</script>

<!-- 締め切りを過ぎたもの、5 分前を切ったもの、余裕のあるものと、提出済みのもの -->
<Story name="Pending lineups" />

<Story
	name="Done tab"
	play={async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole('tab', { name: /終了済み/ }));
		await expect(canvas.getByText('A-1')).toBeVisible();
	}}
/>

<Story name="Nothing to do" args={{ ties: [] }} />
