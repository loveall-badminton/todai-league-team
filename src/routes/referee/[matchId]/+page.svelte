<script lang="ts">
	import { isConfirmableMatchStatus } from '#lib/domain/matchStatus.ts';
	import AppButton from '#lib/components/ui/AppButton.svelte';
	import CourtSideToggle from '#lib/components/CourtSideToggle.svelte';
	import RealtimeSync from '#lib/components/RealtimeSync.svelte';
	import {
		hasScoreUpdate,
		matchChannel,
		type LiveTopicPayloadMap
	} from '#lib/realtime/channels.ts';
	import type { RealtimeUpdate } from '#lib/realtime/updates.ts';
	import { applyRefereeScorePayload, type RefereeLiveView } from './refereeRealtime';
	import { LiveValue } from '#lib/live/index.ts';
	import { refreshAll } from '$app/navigation';
	import { onDestroy, onMount } from 'svelte';
	import { toast } from 'svelte-sonner';
	import type { PageProps } from './$types';
	import RefereeAdvancedControls from './RefereeAdvancedControls.svelte';
	import RefereeCourtDiagram from './RefereeCourtDiagram.svelte';
	import RefereeEventLog from './RefereeEventLog.svelte';
	import RefereeMatchFinishedCard from './RefereeMatchFinishedCard.svelte';
	import RefereeScoreCard from './RefereeScoreCard.svelte';
	import RefereeScoresheet from './RefereeScoresheet.svelte';
	import RefereeStartGameCard from './RefereeStartGameCard.svelte';
	import { CourtEnds } from './courtEnds.svelte';
	import { ScoreSender, type ActionMeta } from './scoreSender.svelte';
	import RefereeSendStatus from './RefereeSendStatus.svelte';
	import { rallyWonCommand, undoCommand } from './referee.remote';
	import { hasFormError, undoLabel as buildUndoLabel, playerOptions } from './refereeUtils';
	import { Undo2 } from '@lucide/svelte';
	import { findUndoTarget } from '#lib/domain/undo.ts';
	import { keepScreenOn } from '#lib/attachments/wakeLock.ts';

	let { data }: PageProps = $props();

	// 試合状態とイベント。リアルタイムや操作の結果で届いた得点を lastSeqNo つきで重ねる
	const scoreView = new LiveValue({
		getServerValue: (): RefereeLiveView => ({ state: data.state, events: data.events }),
		getVersion: (view) => view.state.lastSeqNo,
		apply: (payload: LiveTopicPayloadMap['score'], current) =>
			applyRefereeScorePayload(payload, current)
	});

	let matchState = $derived(scoreView.value.state);
	let matchEvents = $derived(scoreView.value.events);

	function applyRealtimeUpdate(update: RealtimeUpdate<'score'>): 'applied' | 'refresh' | 'ignore' {
		if (!hasScoreUpdate(update.data)) return 'refresh';
		return scoreView.apply(update.data.score);
	}

	type ScoreActionResult =
		| { error: string; conflict?: boolean; retryable?: boolean }
		| { scorePayload: LiveTopicPayloadMap['score'] };

	// 得点操作の送信。冪等キーと表示中の連番を付けて送り、送れなかったら同じキーで送り直す
	const sender = new ScoreSender<ScoreActionResult>({
		getObservedSeqNo: () => matchState.lastSeqNo,
		onResult: handleScoreActionResult,
		onDiscard: refreshAll
	});
	onDestroy(() => sender.dispose());

	async function handleScoreActionResult(result: ScoreActionResult) {
		if ('error' in result) {
			toast.error(result.error);
			// 他の端末の操作と競合した: 手元の表示が古いので最新に読み直す
			if (result.conflict) await refreshAll();
			return;
		}
		if (scoreView.apply(result.scorePayload) === 'refresh') await refreshAll();
	}

	function sendScoreAction(
		label: string,
		request: (meta: ActionMeta) => Promise<ScoreActionResult>
	): Promise<void> {
		return sender.send(label, request);
	}

	function hasScorePayload(v: unknown): v is { scorePayload: LiveTopicPayloadMap['score'] } {
		return typeof v === 'object' && v !== null && 'scorePayload' in v;
	}

	async function handleStartFormResult(result: unknown) {
		if (hasFormError(result)) {
			toast.error(result.error);
			if ('conflict' in result && result.conflict) await refreshAll();
			return;
		}
		if (hasScorePayload(result) && scoreView.apply(result.scorePayload) === 'refresh') {
			await refreshAll();
		}
	}

	let currentGame = $derived(
		matchState.games.find((game) => game.gameNo === matchState.currentGameNo)
	);

	let isLocked = $derived(matchState.status === 'confirmed');
	// 試合開始前は、開始の設定だけを出す(押せない得点ボタンや空の得点表を並べない)
	let isBeforeStart = $derived(matchState.status === 'scheduled');
	let isScoringLocked = $derived(isLocked || !!data.match.winnerConfirmedAt);
	let scoreActionPending = $derived(sender.busy);

	// サーバーと同じ規則で、直前の操作だけを取り消しの対象にする(棄権のあとなら棄権を取り消す)
	let lastUndoableEvent = $derived(findUndoTarget(matchEvents));

	function undoLabel(e: (typeof matchEvents)[number]): string {
		return buildUndoLabel(e, sideAName, sideBName, { left: leftSide, right: rightSide });
	}

	let sideAPlayers = $derived(data.players.filter((player) => player.side === 'A'));
	let sideBPlayers = $derived(data.players.filter((player) => player.side === 'B'));
	let sideAName = $derived(data.match.sides.find((side) => side.side === 'A')?.displayName ?? 'A');
	let sideBName = $derived(data.match.sides.find((side) => side.side === 'B')?.displayName ?? 'B');
	let savedRefereeName = $derived(data.match.refereeName ?? '');
	let winnerConfirmed = $derived(!!data.match.winnerConfirmedAt);
	let hasRefereeName = $derived(!!savedRefereeName.trim());
	let winnerSideName = $derived(
		matchState.winnerSide === 'A' ? sideAName : matchState.winnerSide === 'B' ? sideBName : null
	);
	let scoreText = $derived(
		matchState.games.some((g) => g.winnerSide !== null)
			? matchState.games
					.filter((g) => g.winnerSide !== null)
					.map((g) => `${g.score[leftSide]}-${g.score[rightSide]}`)
					.join(', ')
			: null
	);

	let previousGameWinner = $derived(
		matchState.games.find((g) => g.gameNo === matchState.currentGameNo - 1)?.winnerSide
	);
	// 2ゲーム目からは、前のゲームに勝った側が最初にサーブする(BWF 競技規則 10.1)
	let allPlayerItems = $derived(
		previousGameWinner === 'A'
			? playerOptions(sideAPlayers)
			: previousGameWinner === 'B'
				? playerOptions(sideBPlayers)
				: [...playerOptions(sideAPlayers), ...playerOptions(sideBPlayers)]
	);
	let bFirstPlayerItems = $derived(
		previousGameWinner === 'A'
			? playerOptions(sideBPlayers)
			: previousGameWinner === 'B'
				? playerOptions(sideAPlayers)
				: [...playerOptions(sideBPlayers), ...playerOptions(sideAPlayers)]
	);

	// エンド(コートの左右)。端末ごとに localStorage に保存する
	const courtEnds = new CourtEnds(() => matchState.matchId);
	onMount(() => courtEnds.load());
	const doChangeEnds = () => courtEnds.changeEnds();
	let sideAIsLeft = $derived(courtEnds.sideAIsLeft);

	let leftSide = $derived(sideAIsLeft ? ('A' as const) : ('B' as const));
	let rightSide = $derived(sideAIsLeft ? ('B' as const) : ('A' as const));
	let leftSideName = $derived(sideAIsLeft ? sideAName : sideBName);
	let rightSideName = $derived(sideAIsLeft ? sideBName : sideAName);
	let leftSidePlayers = $derived(sideAIsLeft ? sideAPlayers : sideBPlayers);
	let rightSidePlayers = $derived(sideAIsLeft ? sideBPlayers : sideAPlayers);

	let leftAccent = $derived<'pink' | 'cyan'>(leftSide === 'A' ? 'pink' : 'cyan');
	let rightAccent = $derived<'pink' | 'cyan'>(leftSide === 'A' ? 'cyan' : 'pink');
	// 左右の得点カード
	let scoreCards = $derived([
		{ side: leftSide, name: leftSideName, players: leftSidePlayers, accent: leftAccent },
		{ side: rightSide, name: rightSideName, players: rightSidePlayers, accent: rightAccent }
	]);
	let scoreDisabled = $derived(
		matchState.status !== 'playing' || isScoringLocked || scoreActionPending
	);
</script>

<svelte:head>
	<title>スコア入力 | 東大リーグ団体戦</title>
</svelte:head>

<!-- 試合が確定するまでは画面を消さない(スマホを置いてラリーを見ている間に暗くならないように) -->
<h1 class="sr-only">スコア入力</h1>
<div class="grid gap-4" {@attach !isLocked && keepScreenOn}>
	<!-- Header -->
	<div class="flex items-center justify-between text-xs text-muted">
		<span class="text-center">
			第{matchState.currentGameNo}ゲーム · ゲームカウント {matchState.gamesWon[
				leftSide
			]}–{matchState.gamesWon[rightSide]}
		</span>
		<span class="flex flex-1 justify-end">
			<RealtimeSync
				topics={['score']}
				channel={matchChannel(matchState.matchId)}
				refresh={() => refreshAll()}
				applyUpdate={applyRealtimeUpdate}
				debounceMs={0}
			/>
		</span>
	</div>

	<!-- Match finished banner -->
	{#if isConfirmableMatchStatus(matchState.status)}
		<RefereeMatchFinishedCard
			status={matchState.status}
			refereeName={savedRefereeName}
			{winnerSideName}
			{winnerConfirmed}
			{hasRefereeName}
			{isLocked}
			{isScoringLocked}
			{scoreText}
		/>
	{/if}

	<!-- Start game form -->
	{#if matchState.status === 'scheduled' || matchState.status === 'interval'}
		<RefereeStartGameCard
			status={matchState.status}
			currentGameNo={matchState.currentGameNo}
			serverItems={allPlayerItems}
			receiverItems={bFirstPlayerItems}
			leftTeamName={leftSidePlayers[0]?.teamName}
			rightTeamName={rightSidePlayers[0]?.teamName}
			leftPlayers={leftSidePlayers.map((p) => p.name)}
			rightPlayers={rightSidePlayers.map((p) => p.name)}
			accentLeft={leftAccent}
			accentRight={rightAccent}
			onchangeends={doChangeEnds}
			onresult={handleStartFormResult}
		/>
	{/if}

	<RefereeSendStatus {sender} />

	{#if !isBeforeStart}
		<!-- Score + tap buttons -->
		<div class="grid grid-cols-2 gap-3">
			{#each scoreCards as card (card.side)}
				<RefereeScoreCard
					name={card.name}
					teamName={card.players[0]?.teamName}
					score={currentGame?.score[card.side] ?? 0}
					accent={card.accent}
					serviceActive={matchState.service?.servingSide === card.side}
					disabled={scoreDisabled}
					onscore={() =>
						sendScoreAction(`${card.name} 得点`, (meta) =>
							rallyWonCommand({ side: card.side, ...meta })
						)}
				/>
			{/each}
		</div>

		<!-- Court diagram: ラリーのたびに見るので、得点ボタンのすぐ下に置く -->
		<RefereeCourtDiagram
			service={matchState.service}
			{sideAIsLeft}
			{leftAccent}
			{rightAccent}
			{leftSidePlayers}
			{rightSidePlayers}
			players={data.players}
		/>

		<!-- Change-of-ends -->
		<CourtSideToggle ontoggle={doChangeEnds} />
	{/if}
	<!-- Undo button -->
	<!-- 得点ボタンより目立たせない。押し間違えたときにだけ使う。開始前は取り消すものがあるときだけ出す -->
	{#if !isBeforeStart || lastUndoableEvent}
		<AppButton
			variant="secondary"
			class="w-full justify-start px-4 py-2.5 text-left"
			type="button"
			disabled={!lastUndoableEvent || isScoringLocked || scoreActionPending}
			onclick={() =>
				sendScoreAction(
					lastUndoableEvent ? `取り消し（${undoLabel(lastUndoableEvent)}）` : '取り消し',
					(meta) => undoCommand(meta)
				)}
		>
			<Undo2 class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
			<span class="min-w-0">
				<span class="block text-xs text-muted-foreground">直前の記録の取り消し</span>
				<span class="block leading-tight wrap-break-word">
					{lastUndoableEvent ? undoLabel(lastUndoableEvent) : '—'}
				</span>
			</span>
		</AppButton>
	{/if}

	{#if !isBeforeStart}
		<!-- Scoresheet -->
		<RefereeScoresheet events={matchEvents} games={matchState.games} players={data.players} />
	{/if}

	<!-- Advanced controls -->
	{#if !isScoringLocked}
		<RefereeAdvancedControls
			{sideAName}
			{sideBName}
			{sendScoreAction}
			beforeStart={isBeforeStart}
		/>
	{/if}

	<!-- Event log -->
	{#if matchEvents.length > 0}
		<RefereeEventLog events={matchEvents} />
	{/if}
</div>
