<script lang="ts">
	import SectionLabel from '#lib/components/ui/SectionLabel.svelte';
	import SortableTieItem from '#lib/components/SortableTieItem.svelte';
	import type { RemoteQueryUpdate } from '$app/server';
	import type { TieSummary } from '#lib/server/repositories/tokyoLeagueRepository.ts';
	import type { EntityOption } from '#lib/types/entities.ts';
	import { DragDropProvider } from '@dnd-kit/svelte';

	// 決勝トーナメントの試合カードの一覧(並べ替えはしない)
	let {
		label,
		ties,
		teams,
		updates
	}: {
		label: string;
		ties: TieSummary[];
		teams: EntityOption[];
		updates: RemoteQueryUpdate[];
	} = $props();
</script>

{#if ties.length > 0}
	<section class="space-y-2">
		<SectionLabel>{label}</SectionLabel>
		<DragDropProvider>
			<div class="space-y-1.5">
				{#each ties as tie, index (tie.id)}
					<SortableTieItem {tie} {index} sortable={false} {teams} {updates} />
				{/each}
			</div>
		</DragDropProvider>
	</section>
{/if}
