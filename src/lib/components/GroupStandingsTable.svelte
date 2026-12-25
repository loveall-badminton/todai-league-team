<script lang="ts">
	import ScrollRegion from '#lib/components/ui/ScrollRegion.svelte';
	import StatusBadge from './StatusBadge.svelte';
	import { resolve } from '$app/paths';
	import type { EntityOption } from '#lib/types/entities.ts';
	import type { GroupStanding } from '#lib/server/services/standingService.ts';
	import { cn } from '#lib/utils/cn.ts';
	import { tableCell, tableHeadCell, tableStyles } from '#lib/components/ui/tableStyles.ts';
	import { getCellInfo, type StandingsTieRecord } from '#lib/utils/standings.ts';
	import type { Snippet } from 'svelte';

	type TieRecord = StandingsTieRecord;

	let {
		standings,
		ties,
		teams,
		linkTies = false,
		tieHref,
		extraHead,
		extraCell
	}: {
		standings: GroupStanding[];
		ties: TieRecord[];
		teams: EntityOption[];
		linkTies?: boolean;
		tieHref?: (tieId: string) => ReturnType<typeof resolve>;
		extraHead?: Snippet;
		extraCell?: Snippet<[GroupStanding]>;
	} = $props();

	const { table, headRow, row: tableRow, empty } = tableStyles();

	let showTieLinks = $derived(linkTies || !!tieHref);
	function getTieHref(tieId: string): ReturnType<typeof resolve> {
		return tieHref ? tieHref(tieId) : resolve('/ties/[tieId]', { tieId });
	}

	function cellInfo(rowTeamId: string, colTeamId: string) {
		return getCellInfo(rowTeamId, colTeamId, ties);
	}
</script>

<ScrollRegion label="順位表">
	<table class={cn(table(), 'min-w-md whitespace-nowrap sm:min-w-180')}>
		<thead>
			<tr class={headRow()}>
				<th class={tableHeadCell({ class: 'w-8 sm:w-10' })}>順位</th>
				<th class={tableHeadCell({ class: 'min-w-24 sm:min-w-28' })}>チーム</th>
				{#each teams as team (team.id)}
					<th
						class={tableHeadCell({ align: 'center', compact: true, class: 'min-w-14 sm:min-w-18' })}
					>
						{team.name}
					</th>
				{/each}
				<th class={tableHeadCell({ align: 'center', compact: true, class: 'w-12 sm:w-16' })}
					>団体</th
				>
				<th class={tableHeadCell({ align: 'center', compact: true, class: 'w-12 sm:w-16' })}
					>種目</th
				>
				<th class={tableHeadCell({ align: 'center', compact: true, class: 'w-12 sm:w-16' })}
					>ゲーム</th
				>
				{@render extraHead?.()}
			</tr>
		</thead>
		<tbody>
			{#if standings.length === 0}
				<tr>
					<td colspan={4 + teams.length} class={empty()}>
						チームが登録されると順位表が表示されます。
					</td>
				</tr>
			{:else}
				{#each standings as row (row.teamId)}
					<tr class={cn(tableRow(), row.requiresTiebreaker && 'bg-warning-bg')}>
						<td class={tableCell({ align: 'center', class: 'font-bold text-muted tabular-nums' })}>
							{row.rank ?? '—'}
						</td>
						<td class={tableCell({ class: 'font-medium text-default' })}>{row.teamName}</td>
						{#each teams as col (col.id)}
							<td class={tableCell({ align: 'center', compact: true })}>
								{#if row.teamId === col.id}
									<span class="text-muted">—</span>
								{:else}
									{const cell = $derived(cellInfo(row.teamId, col.id))}
									{#if cell?.done}
										{const colorClass = $derived(
											cell.won
												? 'bg-success-bg text-success'
												: cell.lost
													? 'bg-danger-bg text-danger'
													: 'bg-zinc-100 text-zinc-600'
										)}
										{#if showTieLinks}
											<a
												href={getTieHref(cell.tie.id)}
												data-sveltekit-preload-data="tap"
												class={cn(
													'inline-flex min-w-12 flex-col items-center rounded-control px-2 py-0.5 text-xs font-semibold',
													colorClass
												)}
											>
												<span class="font-normal">{cell.tie.tieCode}</span>
												<span class="tabular-nums">{cell.myScore}–{cell.theirScore}</span>
											</a>
										{:else}
											<span
												class={cn(
													'inline-flex min-w-12 flex-col items-center rounded-control px-2 py-0.5 text-xs font-semibold',
													colorClass
												)}
											>
												<span class="font-normal">{cell.tie.tieCode}</span>
												<span class="tabular-nums">{cell.myScore}–{cell.theirScore}</span>
											</span>
										{/if}
									{:else if cell}
										{#if showTieLinks}
											<a
												href={getTieHref(cell.tie.id)}
												data-sveltekit-preload-data="tap"
												class="inline-flex flex-col items-center hover:opacity-80"
											>
												<span class="text-2xs text-muted">{cell.tie.tieCode}</span>
												<StatusBadge
													status={cell.tie.status === 'playing' ? 'playing' : 'scheduled'}
												/>
											</a>
										{:else}
											<div class="inline-flex flex-col items-center">
												<span class="text-2xs text-muted">{cell.tie.tieCode}</span>
												<StatusBadge
													status={cell.tie.status === 'playing' ? 'playing' : 'scheduled'}
												/>
											</div>
										{/if}
									{:else}
										<span class="text-xs text-muted">-</span>
									{/if}
								{/if}
							</td>
						{/each}
						<td
							class={tableCell({
								align: 'center',
								compact: true,
								class: 'text-muted-emphasis tabular-nums'
							})}
						>
							{row.teamMatchesWon}-{row.teamMatchesLost}
						</td>
						<td
							class={tableCell({
								align: 'center',
								compact: true,
								class: 'text-muted-emphasis tabular-nums'
							})}
						>
							{row.rubbersWon}-{row.rubbersLost}
						</td>
						<td
							class={tableCell({
								align: 'center',
								compact: true,
								class: 'text-muted tabular-nums'
							})}
						>
							{row.gamesWon}-{row.gamesLost}
						</td>
						{@render extraCell?.(row)}
					</tr>
				{/each}
			{/if}
		</tbody>
	</table>
</ScrollRegion>
