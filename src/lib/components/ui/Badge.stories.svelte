<script module lang="ts">
	import { defineMeta } from '@storybook/sveltekit';
	import Badge from './Badge.svelte';
	import { BADGE_TONES, BADGE_VARIANTS } from '../../../stories/designCatalog';

	// 色の名前ではなく役割(tone)で選ぶ。状態を表すときは StatusBadge を使う
	const { Story } = defineMeta({
		title: 'UI/Badge',
		component: Badge,
		args: { tone: 'neutral', variant: 'subtle', size: 'sm' },
		argTypes: {
			tone: { control: 'select', options: BADGE_TONES },
			variant: { control: 'inline-radio', options: BADGE_VARIANTS },
			size: { control: 'inline-radio', options: ['sm', 'md'] }
		}
	});
</script>

<Story name="Playground">
	{#snippet template(args)}
		<Badge tone={args.tone} variant={args.variant} size={args.size}>ラベル</Badge>
	{/snippet}
</Story>

<Story name="Tones and variants">
	{#snippet template()}
		<div class="space-y-3">
			{#each BADGE_VARIANTS as variant (variant)}
				<div class="flex flex-wrap items-center gap-2">
					<span class="w-20 shrink-0 font-mono text-xs text-muted">{variant}</span>
					{#each BADGE_TONES as tone (tone)}
						<Badge {tone} {variant}>{tone}</Badge>
					{/each}
				</div>
			{/each}
		</div>
	{/snippet}
</Story>
