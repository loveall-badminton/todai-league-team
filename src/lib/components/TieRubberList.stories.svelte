<script module lang="ts">
	import { defineMeta } from '@storybook/sveltekit';
	import { expect } from 'storybook/test';
	import { tieRubbers } from '../../stories/fixtures/league';
	import TieRubberList from './TieRubberList.svelte';

	// 対戦 5 種目の表(運営の対戦画面、PC)。右の「状態」「操作」の列は呼び出し元の画面から extraCell で足す
	const { Story } = defineMeta({
		title: 'Screens/Tie/TieRubberList',
		component: TieRubberList,
		globals: { viewport: { value: 'pc', isRotated: false } },
		args: { rubbers: tieRubbers, teamAName: '赤門クラブ', teamBName: '本郷シャトルズ' }
	});
</script>

<Story
	name="During a tie"
	play={async ({ canvas }) => {
		await expect(canvas.getAllByRole('row')).toHaveLength(1 + tieRubbers.length);
	}}
/>

<Story name="No rubbers" args={{ rubbers: [] }} />
