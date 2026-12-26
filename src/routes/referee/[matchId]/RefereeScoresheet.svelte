<script lang="ts">
	import ScrollRegion from '#lib/components/ui/ScrollRegion.svelte';
	import Badge from '#lib/components/ui/Badge.svelte';
	import Card from '#lib/components/ui/Card.svelte';
	import { cn } from '#lib/utils/cn.ts';
	import {
		buildScoresheetByGame,
		buildSheetColumns,
		type EventRow,
		type GameState,
		type MatchPlayer,
		type SheetColumn
	} from './scoresheetHelpers';

	let {
		events,
		games,
		players
	}: {
		events: EventRow[];
		games: GameState[];
		players: MatchPlayer[];
	} = $props();

	let scoresheetByGame = $derived(
		buildScoresheetByGame(events, games, players).map((game) => ({
			...game,
			columns: buildSheetColumns(game)
		}))
	);
	let aPlayers = $derived(players.filter((p) => p.side === 'A'));
	let bPlayers = $derived(players.filter((p) => p.side === 'B'));

	function cellScore(column: SheetColumn, playerId: string, side: 'A' | 'B'): number | null {
		const cell = column.cells.find((c) => c.playerId === playerId);
		if (!cell) return null;
		return side === 'A' ? cell.scoreA : cell.scoreB;
	}
</script>

<Card class="overflow-hidden">
	{#each scoresheetByGame as game, gi (gi)}
		<div class={cn('pb-4', gi > 0 && 'border-t border-border pt-4')}>
			<div class="mb-3 flex items-center justify-between">
				<p class="text-xs font-normal tracking-wide text-muted">第{game.gameNo}ゲーム</p>
				{#if game.winnerSide}
					<Badge tone={game.winnerSide === 'A' ? 'courtA' : 'courtB'} class="font-bold">
						{game.finalScoreA}–{game.finalScoreB}
					</Badge>
				{/if}
			</div>

			<ScrollRegion label={`第${game.gameNo}ゲームのスコアシート`}>
				<table class="w-full border-collapse text-xs">
					<tbody>
						{#each aPlayers as player (player.id)}
							<tr class={cn('w-fit border-b border-border-subtle')}>
								<td
									class="sticky left-0 z-10 border-r border-border bg-court-a-bg px-2 py-1.5 font-normal whitespace-nowrap text-court-a"
									style="min-width: 5rem; max-width: 7rem;"
								>
									<div class="flex items-center gap-1 truncate">
										<span class="truncate">{player.name}</span>
									</div>
								</td>
								<td class="p-0">
									<div class="flex items-stretch">
										{#each game.columns as column, ci (ci)}
											{const score = $derived(cellScore(column, player.id, 'A'))}
											<div
												class="flex min-w-7 items-center justify-center border-r border-border-subtle px-1 py-1.5 font-normal text-court-a tabular-nums"
											>
												{score ?? ''}
											</div>
											{#if column.serviceOver && ci < game.columns.length - 1}
												<div class="flex items-center border-r-2 border-zinc-300"></div>
											{/if}
										{:else}
											<div class="px-2 py-1.5 text-muted">—</div>
										{/each}
									</div>
								</td>
							</tr>
						{/each}
					</tbody>

					<tbody>
						<tr>
							<td
								class="sticky left-0 z-10 border-y-2 border-zinc-400 bg-zinc-100 px-2 py-0.5 text-center text-2xs font-normal tracking-wider text-muted"
							>
								—
							</td>
							<td class="border-y-2 border-zinc-400 bg-zinc-100 p-0">
								<div class="flex items-stretch">
									{#each game.columns as column, ci (ci)}
										<div class="min-w-7 border-r border-zinc-300 px-1 py-0.5"></div>
										{#if column.serviceOver && ci < game.columns.length - 1}
											<div class="border-r-2 border-zinc-300"></div>
										{/if}
									{/each}
								</div>
							</td>
						</tr>
					</tbody>

					<tbody>
						{#each bPlayers as player (player.id)}
							<tr class={cn('w-fit border-b border-border-subtle')}>
								<td
									class="sticky left-0 z-10 border-r border-border bg-court-b-bg px-2 py-1.5 font-normal whitespace-nowrap text-court-b"
									style="min-width: 5rem; max-width: 7rem;"
								>
									<div class="flex items-center gap-1 truncate">
										<span class="truncate">{player.name}</span>
									</div>
								</td>
								<td class="p-0">
									<div class="flex items-stretch">
										{#each game.columns as column, ci (ci)}
											{const score = $derived(cellScore(column, player.id, 'B'))}
											<div
												class="flex min-w-7 items-center justify-center border-r border-border-subtle px-1 py-1.5 font-normal text-court-b tabular-nums"
											>
												{score ?? ''}
											</div>
											{#if column.serviceOver && ci < game.columns.length - 1}
												<div class="flex items-center border-r-2 border-zinc-300"></div>
											{/if}
										{:else}
											<div class="px-2 py-1.5 text-muted">—</div>
										{/each}
									</div>
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</ScrollRegion>

			<div class="mt-2 flex items-center gap-4 text-2xs text-muted">
				<span>太線 ＝ サービスオーバー</span>
				<span>数字 ＝ サーバー側得点</span>
			</div>
		</div>
	{:else}
		<div class="px-5 py-8 text-center text-sm text-muted">得点データがありません</div>
	{/each}
</Card>
