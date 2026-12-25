<script module lang="ts">
	import { defineMeta } from '@storybook/sveltekit';
	import { myTeamId, scheduleTies } from '../../stories/fixtures/tasks';
	import LiveSchedule from './LiveSchedule.svelte';

	// ライブ画面の進行表。A リーグの途中(終わった対戦、進行中、オーダー待ち、予定)
	const { Story } = defineMeta({
		title: 'Screens/Live/Schedule',
		component: LiveSchedule,
		globals: { viewport: { value: 'iphoneSe', isRotated: false } },
		args: { query: { current: scheduleTies } }
	});
</script>

<Story name="Viewer" />

<!-- チームのアカウントで見たとき: 自分の対戦に印が付く -->
<Story name="Team account" args={{ myTeamId }} />

<Story name="Loading" args={{ query: { current: undefined } }} />
