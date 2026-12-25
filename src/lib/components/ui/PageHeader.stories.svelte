<script module lang="ts">
	import { defineMeta } from '@storybook/sveltekit';
	import PageHeader from './PageHeader.svelte';
	import SectionLabel from './SectionLabel.svelte';
	import AppButton from './AppButton.svelte';

	const { Story } = defineMeta({
		title: 'UI/PageHeader',
		component: PageHeader,
		args: { title: '対戦一覧', description: '予選と決勝の対戦をまとめて管理します。', eyebrow: '' }
	});
</script>

<Story name="Playground">
	{#snippet template(args)}
		<PageHeader title={args.title} description={args.description} eyebrow={args.eyebrow} />
	{/snippet}
</Story>

<Story name="With actions">
	{#snippet template(args)}
		<PageHeader title={args.title} description={args.description}>
			{#snippet actions()}
				<AppButton type="button">対戦を作成</AppButton>
			{/snippet}
		</PageHeader>
	{/snippet}
</Story>

<!-- 画面の中の小見出し -->
<Story name="Section label">
	{#snippet template()}
		<SectionLabel>進行中</SectionLabel>
	{/snippet}
</Story>
