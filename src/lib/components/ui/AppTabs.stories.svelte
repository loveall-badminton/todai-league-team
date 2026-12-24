<script module lang="ts">
	import { defineMeta } from '@storybook/sveltekit';
	import AppTabs from './AppTabs.svelte';

	const { Story } = defineMeta({
		title: 'UI/AppTabs',
		component: AppTabs,
		args: {
			value: 'all',
			items: [
				{ value: 'all', label: 'すべて', count: 30 },
				{ value: 'playing', label: '進行中', count: 2 },
				{ value: 'finished', label: '結果確認待ち', count: 4 }
			]
		}
	});
</script>

<Story name="Default" />
