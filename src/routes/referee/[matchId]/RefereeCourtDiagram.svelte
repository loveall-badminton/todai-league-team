<!--
@component
上から見たコート。選手をサービスコートに置き、サーバーからレシーバーへ矢印を引く。
寸法は本物のコート(13.4m × 6.1m)の比。左右は審判から見たエンド。
-->
<script lang="ts">
	import type { ServiceState, MatchPlayer } from '#lib/domain/types.ts';
	import Card from '#lib/components/ui/Card.svelte';
	import { cn } from '#lib/utils/cn.ts';

	let {
		service,
		sideAIsLeft,
		leftAccent,
		rightAccent,
		leftSidePlayers,
		rightSidePlayers,
		players
	}: {
		service: ServiceState | null | undefined;
		sideAIsLeft: boolean;
		leftAccent: 'pink' | 'cyan';
		rightAccent: 'pink' | 'cyan';
		leftSidePlayers: MatchPlayer[];
		rightSidePlayers: MatchPlayer[];
		players: MatchPlayer[];
	} = $props();

	// コートの座標は 0.1m 単位(長さ 134、幅 61)。ネットは x = 67
	const W = 134;
	const H = 61;
	const NET = 67;
	const SHORT = 19.8; // ネットからショートサービスラインまで
	const LONG = 7.6; // ベースラインからダブルスのロングサービスラインまで
	const SIDE = 4.6; // シングルスのサイドラインの内側の幅
	const MID = H / 2;

	// 選手を置く位置: 左右のコートの、上下のサービスコートの真ん中
	const X = { left: (LONG + NET - SHORT) / 2, right: (W - LONG + NET + SHORT) / 2 };
	const Y = { top: (SIDE + MID) / 2, bottom: (MID + H - SIDE) / 2 };

	type End = 'left' | 'right';
	type Spot = { playerId: string; end: End; row: 'top' | 'bottom' };

	/**
	 * ネットに向かって立つ選手から見た「右・左」を、図の上下に直す。
	 * 左のエンドの選手は右を向いているので右手が下、右のエンドの選手は左を向いているので右手が上
	 */
	function rowFor(end: End, court: 'right' | 'left'): 'top' | 'bottom' {
		if (end === 'left') return court === 'right' ? 'bottom' : 'top';
		return court === 'right' ? 'top' : 'bottom';
	}

	let sideOfEnd = $derived({
		left: sideAIsLeft ? ('A' as const) : ('B' as const),
		right: sideAIsLeft ? ('B' as const) : ('A' as const)
	});

	let spots = $derived.by((): Spot[] => {
		if (!service) return [];
		if (service.discipline === 'doubles') {
			return (['left', 'right'] as const).flatMap((end) => {
				const assignment = service.courtAssignments[sideOfEnd[end]];
				return [
					{ playerId: assignment.right, end, row: rowFor(end, 'right') },
					{ playerId: assignment.left, end, row: rowFor(end, 'left') }
				];
			});
		}
		// シングルス: サーバーもレシーバーも、サービスコートと同じ側(右か左)に立つ
		return (['left', 'right'] as const).flatMap((end) => {
			const player = (end === 'left' ? leftSidePlayers : rightSidePlayers)[0];
			return player ? [{ playerId: player.id, end, row: rowFor(end, service.serviceCourt) }] : [];
		});
	});

	function position(spot: Spot) {
		return { x: X[spot.end], y: Y[spot.row] };
	}

	// サーバーからレシーバーへの矢印。名前に重ならないよう、両端を少し縮める
	let arrow = $derived.by(() => {
		const from = spots.find((s) => s.playerId === service?.serverPlayerId);
		const to = spots.find((s) => s.playerId === service?.receiverPlayerId);
		if (!from || !to) return null;
		const a = position(from);
		const b = position(to);
		const dx = b.x - a.x;
		const dy = b.y - a.y;
		const length = Math.hypot(dx, dy);
		const trim = 17;
		return {
			x1: a.x + (dx / length) * trim,
			y1: a.y + (dy / length) * trim,
			x2: b.x - (dx / length) * trim,
			y2: b.y - (dy / length) * trim
		};
	});

	function playerName(id: string): string {
		return players.find((p) => p.id === id)?.name ?? '-';
	}

	// 図の中の名前は読み上げられないので、図全体の名前で並びを伝える
	let courtLabel = $derived(
		spots.length === 0
			? 'コート図'
			: `コート図。${(['left', 'right'] as const)
					.map(
						(end) =>
							`${end === 'left' ? '左' : '右'}: ${spots
								.filter((s) => s.end === end)
								.map((s) => `${s.row === 'top' ? '上' : '下'} ${playerName(s.playerId)}`)
								.join('、')}`
					)
					.join('。')}`
	);

	function accentOf(end: End) {
		return end === 'left' ? leftAccent : rightAccent;
	}
</script>

{#if service}
	<Card>
		<div class="mb-2 flex items-baseline justify-between gap-3 text-xs">
			<p class={cn('font-bold', leftAccent === 'pink' ? 'text-court-a' : 'text-court-b')}>
				左 <span class="font-normal text-muted-emphasis">{leftSidePlayers[0]?.teamName ?? ''}</span>
			</p>
			<p class={cn('font-bold', rightAccent === 'pink' ? 'text-court-a' : 'text-court-b')}>
				<span class="font-normal text-muted-emphasis">{rightSidePlayers[0]?.teamName ?? ''}</span> 右
			</p>
		</div>

		<div class="relative aspect-[134/61] w-full" role="img" aria-label={courtLabel}>
			<svg
				class="absolute inset-0 h-full w-full"
				viewBox="0 0 {W} {H}"
				aria-hidden="true"
				fill="none"
			>
				<!-- 左右のエンドを、それぞれのチームの色でうすく塗る -->
				<rect
					x="0"
					y="0"
					width={NET}
					height={H}
					class={leftAccent === 'pink' ? 'fill-court-a-bg' : 'fill-court-b-bg'}
				/>
				<rect
					x={NET}
					y="0"
					width={NET}
					height={H}
					class={rightAccent === 'pink' ? 'fill-court-a-bg' : 'fill-court-b-bg'}
				/>
				<g class="stroke-zinc-300" stroke-width="0.6">
					<rect x="0.3" y="0.3" width={W - 0.6} height={H - 0.6} />
					<line x1="0" y1={SIDE} x2={W} y2={SIDE} />
					<line x1="0" y1={H - SIDE} x2={W} y2={H - SIDE} />
					<line x1={LONG} y1="0" x2={LONG} y2={H} />
					<line x1={W - LONG} y1="0" x2={W - LONG} y2={H} />
					<line x1={NET - SHORT} y1="0" x2={NET - SHORT} y2={H} />
					<line x1={NET + SHORT} y1="0" x2={NET + SHORT} y2={H} />
					<line x1="0" y1={MID} x2={NET - SHORT} y2={MID} />
					<line x1={NET + SHORT} y1={MID} x2={W} y2={MID} />
				</g>
				<line x1={NET} y1="-1" x2={NET} y2={H + 1} class="stroke-zinc-500" stroke-width="1.2" />
				{#if arrow}
					<defs>
						<marker
							id="serve-arrow"
							viewBox="0 0 10 10"
							refX="8"
							refY="5"
							markerWidth="5"
							markerHeight="5"
							orient="auto-start-reverse"
						>
							<path d="M0 0 L10 5 L0 10 z" class="fill-zinc-600" />
						</marker>
					</defs>
					<line
						x1={arrow.x1}
						y1={arrow.y1}
						x2={arrow.x2}
						y2={arrow.y2}
						class="stroke-zinc-600"
						stroke-width="0.8"
						stroke-dasharray="2 1.5"
						marker-end="url(#serve-arrow)"
					/>
				{/if}
			</svg>

			{#each spots as spot (spot.playerId)}
				{const isServer = $derived(service.serverPlayerId === spot.playerId)}
				{const isReceiver = $derived(service.receiverPlayerId === spot.playerId)}
				{const pink = $derived(accentOf(spot.end) === 'pink')}
				{const at = $derived(position(spot))}
				<span
					class={cn(
						'absolute max-w-[38%] -translate-x-1/2 -translate-y-1/2 truncate rounded-full px-2 py-0.5 text-xs leading-tight',
						isServer
							? ['font-bold text-white', pink ? 'bg-court-a-solid' : 'bg-court-b-solid']
							: isReceiver
								? [
										'border-2 bg-surface font-bold',
										pink ? 'border-court-a-solid text-court-a' : 'border-court-b-solid text-court-b'
									]
								: 'text-muted-emphasis'
					)}
					style="left: {(at.x / W) * 100}%; top: {(at.y / H) * 100}%"
				>
					{playerName(spot.playerId)}
				</span>
			{/each}
		</div>
	</Card>
{/if}
