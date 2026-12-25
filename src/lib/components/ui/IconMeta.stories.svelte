<script module lang="ts">
	import { defineMeta } from '@storybook/sveltekit';
	import { Clock, MapPin } from '@lucide/svelte';
	import IconMeta from './IconMeta.svelte';

	// アイコンと短い値。マウスを載せると「ラベル: 値」が出る
	const { Story } = defineMeta({ title: 'UI/IconMeta', component: IconMeta });
</script>

<Story name="Default">
	{#snippet template()}
		<div class="flex gap-3 text-xs text-muted-foreground">
			<IconMeta Icon={Clock} label="開始予定" value="09:30" />
			<IconMeta Icon={MapPin} label="会場" value="第一体育館 1-3コート" />
		</div>
	{/snippet}
</Story>
