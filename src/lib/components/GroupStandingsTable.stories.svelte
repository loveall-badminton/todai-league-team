<script module lang="ts">
	import { defineMeta } from '@storybook/sveltekit';
	import { expect } from 'storybook/test';
	import {
		groupStandings,
		groupTeams,
		groupTies,
		tiedStandings
	} from '../../stories/fixtures/league';
	import GroupStandingsTable from './GroupStandingsTable.svelte';

	// リーグの順位表と星取表。ライブの順位画面とリーグ画面で使う
	const { Story } = defineMeta({
		title: 'Screens/League/GroupStandingsTable',
		component: GroupStandingsTable,
		args: { standings: groupStandings, ties: groupTies, teams: groupTeams }
	});
</script>

<Story
	name="During the round robin"
	globals={{ viewport: { value: 'iphoneSe', isRotated: false } }}
	play={async ({ canvas }) => {
		await expect(canvas.getAllByRole('row')).toHaveLength(1 + groupStandings.length);
	}}
/>

<Story name="On a PC" globals={{ viewport: { value: 'pc', isRotated: false } }} />

<Story
	name="Tie needs a decision"
	args={{ standings: tiedStandings }}
	globals={{ viewport: { value: 'iphoneSe', isRotated: false } }}
/>

<Story name="No teams yet" args={{ standings: [], ties: [], teams: [] }} />
