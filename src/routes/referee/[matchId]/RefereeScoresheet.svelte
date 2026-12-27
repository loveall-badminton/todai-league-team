<script lang="ts">
	import ScrollRegion from '#lib/components/ui/ScrollRegion.svelte';
	import Badge from '#lib/components/ui/Badge.svelte';
	import Card from '#lib/components/ui/Card.svelte';
	import { cn } from '#lib/utils/cn.ts';
	import { scrollToEnd } from '#lib/attachments/scrollToEnd.ts';
	import {
		buildScoresheetByGame,
		buildSheetColumns,
		initialServerAndReceiver,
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

	// いま進んでいるゲームを上に出す
	let scoresheetByGame = $derived(
		buildScoresheetByGame(events, games, players)
			.map((game) => ({
				...game,
				columns: buildSheetColumns(game),
				first: initialServerAndReceiver(game)
			}))
			.toReversed()
	);

	type Row = { player: MatchPlayer; side: 'A' | 'B' };

	let rows = $derived.by((): Row[] =>
		(['A', 'B'] as const).flatMap((side) =>
			players.filter((p) => p.side === side).map((player) => ({ player, side }))
		)
	);

	function cellScore(column: SheetColumn, playerId: string, side: 'A' | 'B'): number | null {
		const cell = column.cells.find((c) => c.playerId === playerId);
		if (!cell) return null;
		return side === 'A' ? cell.scoreA : cell.scoreB;
	}
</script>

<Card class="overflow-hidden">
	{#each scoresheetByGame as game, gi (game.gameNo)}
		<div class={cn(gi > 0 && 'mt-4 border-t border-border pt-4')}>
			<div class="mb-2 flex items-center justify-between">
				<p class="text-xs font-normal tracking-wide text-muted">第{game.gameNo}ゲーム</p>
				{#if game.winnerSide}
					<Badge tone={game.winnerSide === 'A' ? 'courtA' : 'courtB'} class="font-bold">
						{game.finalScoreA}–{game.finalScoreB}
					</Badge>
				{/if}
			</div>

			<!-- いちばん新しい得点が見えるよう、右端まで送っておく -->
			<ScrollRegion
				label={`第${game.gameNo}ゲームのスコアシート`}
				{@attach scrollToEnd(game.columns.length)}
			>
				<table class="border-collapse text-xs">
					<tbody>
						{#each rows as row, ri (row.player.id)}
							{const firstOfB = $derived(row.side === 'B' && rows[ri - 1]?.side === 'A')}
							<!-- 行のあいだに薄い横線。チームの境目だけ少し濃い線 -->
							<tr class="border-b border-border-subtle last:border-b-0">
								<th
									scope="row"
									class={cn(
										'sticky left-0 z-10 max-w-28 truncate px-2 py-1.5 text-left font-normal whitespace-nowrap',
										firstOfB && 'shadow-[inset_0_2px_0_var(--color-zinc-300)]',
										row.side === 'A' ? 'bg-court-a-bg text-court-a' : 'bg-court-b-bg text-court-b'
									)}
									title={row.player.name}
								>
									{row.player.name}
								</th>
								<!-- 紙のスコアシートと同じく、最初の 0 の左に S(サーバー)と R(レシーバー)を書く -->
								<td
									class={cn(
										'h-7 min-w-5 pr-0.5 pl-2 text-center text-2xs font-bold',
										row.side === 'A' ? 'text-court-a' : 'text-court-b',
										firstOfB && 'shadow-[inset_0_2px_0_var(--color-zinc-300)]'
									)}
								>
									{row.player.id === game.first.server
										? 'S'
										: row.player.id === game.first.receiver
											? 'R'
											: ''}
								</td>
								{#each game.columns as column, ci (ci)}
									<td
										class={cn(
											'h-7 min-w-6 px-1 text-center tabular-nums',
											firstOfB && 'shadow-[inset_0_2px_0_var(--color-zinc-300)]',
											row.side === 'A' ? 'text-court-a' : 'text-court-b'
										)}
									>
										{cellScore(column, row.player.id, row.side) ?? ''}
									</td>
								{:else}
									<td class="px-2 text-muted">—</td>
								{/each}
							</tr>
						{/each}
					</tbody>
				</table>
			</ScrollRegion>
		</div>
	{:else}
		<div class="px-5 py-8 text-center text-sm text-muted">得点データがありません</div>
	{/each}
</Card>
