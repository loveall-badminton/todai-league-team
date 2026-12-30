<script lang="ts">
	import Skeleton from '#lib/components/ui/Skeleton.svelte';
	import { slide } from 'svelte/transition';
	import { prefersReducedMotion } from 'svelte/motion';
	import type { TiePageData } from '#lib/server/services/liveBoardService.ts';
	import type { ProgressionRealtimeState } from '../../progressionRealtime';
	import {
		courtDisplayLabel,
		phaseLabel,
		rubberLabel,
		rubberShortLabel,
		rubberStatusLabel
	} from '#lib/domain/tokyoLeagueLabels.ts';
	import AppTabs from '#lib/components/ui/AppTabs.svelte';
	import Card from '#lib/components/ui/Card.svelte';
	import IconMeta from '#lib/components/ui/IconMeta.svelte';
	import { ChevronDown, MapPin } from '@lucide/svelte';
	import { cn } from '#lib/utils/cn.ts';
	import { flashOnChange } from '#lib/attachments/changeFeedback.ts';
	import { confettiOnWin } from '#lib/attachments/confetti.ts';
	import { RUBBER_WINS_TO_CLINCH } from '#lib/domain/tieProgress.ts';
	import {
		filterScorePointsByGame,
		getScoreProgressionGameNos
	} from '#lib/utils/scoreProgression.ts';

	type TieRubber = TiePageData['rubbers'][number];

	interface Props {
		tie: TiePageData['tie'];
		rubbers: TieRubber[];
		progressionQuery: { current: ProgressionRealtimeState | null };
		expandedRubberId?: string | null;
		onExpand?: () => void;
	}

	let {
		tie,
		rubbers,
		progressionQuery,
		expandedRubberId = $bindable(null),
		onExpand
	}: Props = $props();

	let byMatchId = $derived(progressionQuery.current?.byMatchId ?? {});

	// 種目の勝ちは届いた得点からすぐ分かるので、チームの勝ち数もそこから数える。
	// サーバーの teamScore は試合が終わって少しあとに取り直すまで古いままになる
	let winsA = $derived(rubbers.filter((r) => r.winnerSide === 'A').length);
	let winsB = $derived(rubbers.filter((r) => r.winnerSide === 'B').length);
	let tieWinner: 'A' | 'B' | null = $derived(
		winsA >= RUBBER_WINS_TO_CLINCH ? 'A' : winsB >= RUBBER_WINS_TO_CLINCH ? 'B' : null
	);
	let selectedGameByRubberId: Record<string, string> = $state({});

	// Cache module import so {#await} resolves instantly after first expansion
	let chartModulePromise: Promise<typeof import('../../ScoreProgressChart.svelte')> | null = null;
	function getChartModule() {
		chartModulePromise ??= import('../../ScoreProgressChart.svelte');
		return chartModulePromise;
	}

	function toggleRubber(rubberId: string) {
		const willExpand = expandedRubberId !== rubberId;
		expandedRubberId = expandedRubberId === rubberId ? null : rubberId;
		if (willExpand) onExpand?.();
	}

	function selectGame(rubberId: string, value: string) {
		selectedGameByRubberId = { ...selectedGameByRubberId, [rubberId]: value };
	}

	function winnerSideOf(rubber: TieRubber): 'A' | 'B' | null {
		return rubber.winnerSide === 'A' || rubber.winnerSide === 'B' ? rubber.winnerSide : null;
	}

	function progressionPoints(rubber: TieRubber) {
		if (!rubber.matchId) return [];
		return byMatchId[rubber.matchId] ?? [];
	}

	function availableGameNos(rubber: TieRubber) {
		const points = progressionPoints(rubber);
		const fromPoints = getScoreProgressionGameNos(points);
		const fromDetails = rubber.gameDetails.map((d) => d.gameNo);
		return [...new Set([...fromDetails, ...fromPoints])].sort((a, b) => a - b);
	}

	function selectedGameNo(rubber: TieRubber) {
		const gameNos = availableGameNos(rubber);
		if (gameNos.length === 0) return null;
		const selected = Number(selectedGameByRubberId[rubber.id]);
		return gameNos.includes(selected) ? selected : gameNos[gameNos.length - 1];
	}

	function scoreForGame(rubber: TieRubber, gameNo: number | null) {
		const points = progressionPoints(rubber);
		const gamePoints = filterScorePointsByGame(points, gameNo);
		const lastPoint = gamePoints[gamePoints.length - 1];
		if (lastPoint) return lastPoint;
		if (gameNo == null) return null;
		const detail = rubber.gameDetails.find((g) => g.gameNo === gameNo);
		return detail ? { scoreA: detail.scoreA, scoreB: detail.scoreB } : null;
	}
</script>

{#snippet rubberScore(rubber: TieRubber)}
	{const isPlaying = $derived(rubber.status === 'playing')}
	{#if rubber.gamesScore !== null}
		<div class="text-center">
			<p
				class={cn(
					'text-xs leading-tight tabular-nums',
					rubber.winnerSide
						? 'font-bold text-success'
						: isPlaying
							? 'font-bold text-success'
							: 'font-bold text-muted-emphasis'
				)}
			>
				{rubber.gamesScore}
			</p>
			{#each rubber.gameDetails as g (g.gameNo)}
				<!-- 点が入ったら、そのゲームの得点を一瞬光らせる -->
				<p
					class={cn(
						'rounded-control px-1 text-2xs tabular-nums',
						isPlaying && g.gameNo === rubber.gameDetails.length
							? 'font-normal text-success/80'
							: 'text-muted'
					)}
					{@attach flashOnChange(`${g.scoreA}-${g.scoreB}`)}
				>
					<span class={cn(g.winnerSide === 'A' && 'font-bold')}>{g.scoreA}</span>
					–
					<span class={cn(g.winnerSide === 'B' && 'font-bold')}>{g.scoreB}</span>
				</p>
			{/each}
		</div>
	{:else}
		<span class="text-center text-xs text-muted">{rubberStatusLabel(rubber.status)}</span>
	{/if}
{/snippet}

{#snippet playerNames(ids: string, side: 'A' | 'B', winnerSide: string | null | undefined)}
	{const names = $derived(ids.split(' / ').filter(Boolean))}
	{const isWinner = $derived(winnerSide === side)}
	{#if names.length > 0}
		<div class="min-w-0 space-y-0.5">
			{#each names as name, i (name + i)}
				<div class={cn('truncate', side === 'A' ? '' : 'text-right', isWinner && 'font-bold')}>
					{name}
				</div>
			{/each}
		</div>
	{:else}
		<span class="text-muted">—</span>
	{/if}
{/snippet}

<!-- Tie header -->
<div style="view-transition-name: tie-card-{tie.id}" {@attach confettiOnWin(tieWinner, 'tie')}>
	<Card class="mb-4" flush>
		<div class="px-5 pt-4 pb-3">
			<p class="text-xs font-normal text-muted">
				{phaseLabel(tie.phase)} · {tie.tieCode}
			</p>
			<IconMeta
				Icon={MapPin}
				label="コート"
				value={courtDisplayLabel(tie.venue, tie.courtBlockCode)}
				class="mt-0.5 text-2xs text-muted"
				iconClass="size-3 shrink-0"
			/>
			<div class="mt-2 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
				<p class="min-w-0 truncate font-bold">{tie.teamAName ?? '未定'}</p>
				<div class="text-center">
					<p
						class="rounded-control px-1 text-3xl leading-none font-bold text-success tabular-nums"
						{@attach flashOnChange(`${winsA}-${winsB}`)}
					>
						{winsA}<span class="mx-1 text-success/40">–</span>{winsB}
					</p>
				</div>
				<p class="min-w-0 truncate text-right font-bold">{tie.teamBName ?? '未定'}</p>
			</div>
		</div>
	</Card>
</div>

<!-- Rubber list -->
<Card class="overflow-hidden" flush>
	{#each rubbers as rubber (rubber.id)}
		{const isPlaying = $derived(rubber.status === 'playing')}
		{const isExpanded = $derived(expandedRubberId === rubber.id)}
		<button
			type="button"
			class={cn(
				'flex w-full items-center gap-x-2 border-b border-zinc-50 px-4 py-2.5 text-left text-xs transition-colors hover:bg-zinc-50',
				isPlaying && 'bg-success-bg/50'
			)}
			aria-expanded={isExpanded}
			onclick={() => toggleRubber(rubber.id)}
			{@attach confettiOnWin(winnerSideOf(rubber), 'rubber')}
		>
			<!-- スマートフォンでは「女子ダブル/ス」と折り返すので短い表記にする -->
			<span class="w-12 shrink-0 font-normal text-muted-foreground sm:w-24">
				<span class="sm:hidden">{rubberShortLabel(rubber.code)}</span>
				<span class="hidden sm:inline">{rubberLabel(rubber.code)}</span>
				<!-- 進行中は背景の色で示す。読み上げでは文字で伝える -->
				{#if isPlaying}
					<span class="sr-only">{rubberStatusLabel(rubber.status)}</span>
				{/if}
			</span>
			<div class="min-w-0 flex-1">
				{@render playerNames(rubber.sideAPlayers ?? '', 'A', rubber.winnerSide)}
			</div>
			<div class="shrink-0">{@render rubberScore(rubber)}</div>
			<div class="min-w-0 flex-1">
				{@render playerNames(rubber.sideBPlayers ?? '', 'B', rubber.winnerSide)}
			</div>
			<ChevronDown
				class={cn(
					'ml-1 size-3.5 shrink-0 text-zinc-300 transition-transform motion-reduce:transition-none',
					isExpanded && 'rotate-180'
				)}
			/>
		</button>
		{#if isExpanded}
			{const gameNos = $derived(availableGameNos(rubber))}
			{const gameNo = $derived(selectedGameNo(rubber))}
			{const points = $derived(progressionPoints(rubber))}
			{const chartPoints = $derived(filterScorePointsByGame(points, gameNo))}
			{const currentScore = $derived(scoreForGame(rubber, gameNo))}
			{const hasProgression = $derived(progressionQuery.current !== null)}
			<div
				transition:slide={{ duration: prefersReducedMotion.current ? 0 : 200 }}
				class="border-b border-border-subtle bg-zinc-50 px-5 py-3"
			>
				<div class="mb-2 flex items-end justify-between gap-3">
					<span class="text-xs font-bold tracking-wide text-muted">スコア推移</span>
					{#if currentScore}
						<p
							class="text-base leading-none font-bold tabular-nums"
							aria-label="スコア推移の得点 {currentScore.scoreA}–{currentScore.scoreB}"
						>
							<span class="text-court-a">{currentScore.scoreA}</span>
							<span class="mx-1 text-muted" aria-hidden="true">–</span>
							<span class="text-court-b">{currentScore.scoreB}</span>
						</p>
					{/if}
				</div>
				{#if gameNos.length > 1}
					<AppTabs
						value={String(gameNo)}
						items={gameNos.map((n) => ({ value: String(n), label: `第${n}ゲーム` }))}
						onValueChange={(value) => selectGame(rubber.id, value)}
						listClass="mb-3"
					/>
				{/if}
				{#if !hasProgression}
					<Skeleton shape="block" class="h-32" />
				{:else if chartPoints.length > 0}
					<svelte:boundary>
						{const ScoreProgressChart = $derived((await getChartModule()).default)}
						<ScoreProgressChart
							points={chartPoints}
							nameA={tie.teamAName ?? 'A'}
							nameB={tie.teamBName ?? 'B'}
						/>
						{#snippet pending()}
							<Skeleton shape="block" class="h-32" />
						{/snippet}
					</svelte:boundary>
				{:else}
					<p class="py-4 text-center text-xs text-muted">スコアデータがありません</p>
				{/if}
			</div>
		{/if}
	{/each}
</Card>
