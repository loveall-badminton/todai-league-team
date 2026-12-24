<script module lang="ts">
	import { defineMeta } from '@storybook/sveltekit';
	import Notice from './Notice.svelte';
	import { NOTICE_TONES } from '../../../stories/designCatalog';

	// 画面に残しておく説明や注意。一時的な結果(保存した・失敗した)はトーストで知らせる
	const { Story } = defineMeta({
		title: 'UI/Notice',
		component: Notice,
		args: { tone: 'info', icon: true },
		argTypes: { tone: { control: 'select', options: NOTICE_TONES } }
	});
</script>

<Story name="Playground">
	{#snippet template(args)}
		<Notice tone={args.tone} icon={args.icon}
			>提出済みです。変更する場合はそのまま編集して再提出してください。</Notice
		>
	{/snippet}
</Story>

<Story name="All tones">
	{#snippet template()}
		<div class="space-y-2">
			{#each NOTICE_TONES as tone (tone)}
				<Notice {tone}
					><span class="font-mono text-xs">{tone}</span> — 画面に残しておく説明や注意</Notice
				>
			{/each}
		</div>
	{/snippet}
</Story>
