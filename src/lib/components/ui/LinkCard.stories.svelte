<script module lang="ts">
	import { defineMeta } from '@storybook/sveltekit';
	import LinkCard from './LinkCard.svelte';

	// 押すと別の画面に移る、カード型の行。href は呼び出し側で resolve() したものを渡す
	const { Story } = defineMeta({
		title: 'UI/LinkCard',
		component: LinkCard,
		args: { href: '#', tone: 'neutral' },
		argTypes: { tone: { control: 'inline-radio', options: ['neutral', 'warning', 'success'] } }
	});
</script>

<Story name="Playground">
	{#snippet template(args)}
		<LinkCard href={args.href} tone={args.tone}>
			<div class="min-w-0">
				<p class="text-sm font-semibold text-default">A-7</p>
				<p class="truncate text-xs text-muted-foreground">理学部 vs 医学部</p>
			</div>
			<span class="text-xs text-muted-foreground">詳細</span>
		</LinkCard>
	{/snippet}
</Story>

<Story name="Tones">
	{#snippet template()}
		<div class="max-w-md space-y-2">
			<LinkCard href="#">
				<span class="text-sm font-medium">neutral</span>
				<span class="text-xs text-muted-foreground">ふつうの一覧</span>
			</LinkCard>
			<LinkCard href="#" tone="warning">
				<span class="text-sm font-medium">warning</span>
				<span class="text-xs text-warning">結果確認待ち</span>
			</LinkCard>
			<LinkCard href="#" tone="success">
				<span class="text-sm font-medium">success</span>
				<span class="text-xs text-success">済んだもの</span>
			</LinkCard>
		</div>
	{/snippet}
</Story>
