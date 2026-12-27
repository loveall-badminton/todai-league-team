<script module lang="ts">
	import { defineMeta } from '@storybook/sveltekit';
	import { expect, userEvent, within } from 'storybook/test';
	import {
		officiatingRubbers,
		officiatingTies,
		remainingMinFrom10
	} from '../../../stories/fixtures/tasks';
	import OfficiatingTasks from './OfficiatingTasks.svelte';

	// チームの「オーダー/審判」画面の審判担当。見本の「いま」は 10:00
	const { Story } = defineMeta({
		title: 'Screens/Team/OfficiatingTasks',
		component: OfficiatingTasks,
		globals: { viewport: { value: 'iphoneSe', isRotated: false } },
		args: {
			ties: officiatingTies,
			rubbersByTieId: officiatingRubbers,
			remainingMin: remainingMinFrom10
		}
	});
</script>

<!-- 進行中の対戦(1 種目は終了)と、まだ種目のない対戦(「このあとの担当」に 1 行ずつ) -->
<Story
	name="Active"
	play={async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByRole('heading', { name: 'このあとの担当' })).toBeVisible();
		await expect(canvas.getByText('B-8')).toBeVisible();
	}}
/>

<Story
	name="Done tab"
	play={async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole('tab', { name: /終了済み/ }));
		await expect(canvas.getByText('B-1')).toBeVisible();
	}}
/>

<Story name="Nothing to do" args={{ ties: [], rubbersByTieId: {} }} />
