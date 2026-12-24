<script module lang="ts">
	import { defineMeta } from '@storybook/sveltekit';
	import StatusBadge from './StatusBadge.svelte';
	import {
		matchStatusLabel,
		rubberStatusLabel,
		submissionStatusLabel,
		tieStatusLabel
	} from '#lib/domain/tokyoLeagueLabels.ts';
	import { statusTone } from '#lib/utils/statusTone.ts';
	import { STATUS_GROUPS } from '../../stories/designCatalog';

	// 状態はまず statusTone で6つのトーンに分け、色はトーンから決まる。
	// 進行中だけ塗りつぶし、黄色は運営の対応待ち、青はチームの動き待ち
	const { Story } = defineMeta({
		title: 'Domain/StatusBadge',
		component: StatusBadge,
		args: { status: 'playing' },
		argTypes: {
			status: { control: 'select', options: STATUS_GROUPS.flatMap((g) => g.statuses) }
		}
	});

	const labelOf = {
		tie: tieStatusLabel,
		rubber: rubberStatusLabel,
		match: matchStatusLabel,
		submission: submissionStatusLabel
	} as const;
</script>

<Story name="Playground" />

<Story name="Every status">
	{#snippet template()}
		<div class="space-y-3">
			{#each STATUS_GROUPS as group (group.name)}
				<div class="flex flex-wrap items-center gap-2">
					<span class="w-24 shrink-0 text-xs font-medium text-muted">{group.name}</span>
					{#each group.statuses as status (status)}
						<span title="{status} → {statusTone(status)}">
							<StatusBadge {status} label={labelOf[group.kind](status)} />
						</span>
					{/each}
				</div>
			{/each}
		</div>
	{/snippet}
</Story>
