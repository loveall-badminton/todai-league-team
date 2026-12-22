<script lang="ts">
	import { isConfirmableMatchStatus } from '#lib/domain/matchStatus.ts';
	import AppButton from '#lib/components/ui/AppButton.svelte';
	import Card from '#lib/components/ui/Card.svelte';
	import CourtSideToggle from '#lib/components/CourtSideToggle.svelte';
	import LongPressButton from '#lib/components/ui/LongPressButton.svelte';
	import RealtimeSync from '#lib/components/RealtimeSync.svelte';
	import {
		hasScoreUpdate,
		matchChannel,
		type LiveTopicPayloadMap
	} from '#lib/realtime/channels.ts';
	import type { RealtimeUpdate } from '#lib/realtime/updates.ts';
	import { applyRefereeScorePayload, type RefereeLiveView } from './refereeRealtime';
	import { OptimisticOverlay } from '#lib/optimistic/index.ts';
	import { cn } from '#lib/utils/cn.ts';
	import { refreshAll } from '$app/navigation';
	import { onMount } from 'svelte';
	import { toast } from 'svelte-sonner';
	import type { PageProps } from './$types';
	import RefereeAdvancedControls from './RefereeAdvancedControls.svelte';
	import RefereeCourtDiagram from './RefereeCourtDiagram.svelte';
	import RefereeEventLog from './RefereeEventLog.svelte';
	import RefereeMatchFinishedCard from './RefereeMatchFinishedCard.svelte';
	import RefereeScoresheet from './RefereeScoresheet.svelte';
	import { rallyWonCommand, start, startGame, undoCommand } from './referee.remote';
	import { loadJsonFromLocalStorage, saveJsonToLocalStorage } from '#lib/utils/localStorage.ts';
	import {
		hasFormError,
		undoLabel as buildUndoLabel,
		findLastUndoableEvent,
		playerOptions
	} from './refereeUtils';
	import * as v from 'valibot';
	import AppSelect from '#lib/components/ui/AppSelect.svelte';
	import { Undo2 } from '@lucide/svelte';

	let { data }: PageProps = $props();

	const scoreOverlay = new OptimisticOverlay({
		getServerData: (): RefereeLiveView => ({ state: data.state, events: data.events }),
		apply: (payload: LiveTopicPayloadMap['score'], current) =>
			applyRefereeScorePayload(payload, current),
		isNewer: (overlay, server) => overlay.state.lastSeqNo > server.state.lastSeqNo
	});

	let matchState = $derived(scoreOverlay.data.state);
	let matchEvents = $derived(scoreOverlay.data.events);

	function applyRealtimeUpdate(update: RealtimeUpdate<'score'>): 'applied' | 'refresh' | 'ignore' {
		if (update.source === 'poll' || !hasScoreUpdate(update.data)) return 'refresh';
		return scoreOverlay.apply(update.data.score);
	}

	type ScoreActionResult = {
		error?: string;
		conflict?: boolean;
		scorePayload?: LiveTopicPayloadMap['score'];
	};

	async function applyScoreAction(run: () => Promise<ScoreActionResult>) {
		try {
			const result = await run();
			if (result.error) {
				toast.error(result.error);
				// 他の端末の操作と競合した: 手元の表示が古いので最新に読み直す
				if (result.conflict) await refreshAll();
				return;
			}
			if (result.scorePayload && scoreOverlay.apply(result.scorePayload) === 'refresh') {
				await refreshAll();
			}
		} catch (err) {
			toast.error(err instanceof Error ? err.message : '操作に失敗しました');
		}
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
		if (hasScorePayload(result) && scoreOverlay.apply(result.scorePayload) === 'refresh') {
			await refreshAll();
		}
	}

	const enhancedStart = start.enhance(async (form) => {
		await form.submit();
		await handleStartFormResult(start.result);
	});

	const enhancedStartGame = startGame.enhance(async (form) => {
		await form.submit();
		await handleStartFormResult(startGame.result);
	});

	const courtSideSchema = v.picklist(['left', 'right']);
	const manualChangeCountSchema = v.pipe(v.number(), v.integer(), v.minValue(0));

	let currentGame = $derived(
		matchState.games.find((game) => game.gameNo === matchState.currentGameNo)
	);

	let isLocked = $derived(matchState.status === 'confirmed');
	let isScoringLocked = $derived(isLocked || !!data.match.winnerConfirmedAt);
	let scoreActionPending = $derived(rallyWonCommand.pending > 0 || undoCommand.pending > 0);

	const undoableEventTypes = ['rally_won', 'match_started', 'game_started'];
	let lastUndoableEvent = $derived(findLastUndoableEvent(matchEvents, undoableEventTypes));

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
	let allPlayerItems = $derived(
		previousGameWinner === 'B'
			? [...playerOptions(sideBPlayers), ...playerOptions(sideAPlayers)]
			: [...playerOptions(sideAPlayers), ...playerOptions(sideBPlayers)]
	);
	let bFirstPlayerItems = $derived(
		previousGameWinner === 'B'
			? [...playerOptions(sideAPlayers), ...playerOptions(sideBPlayers)]
			: [...playerOptions(sideBPlayers), ...playerOptions(sideAPlayers)]
	);

	// ── Change-of-ends tracking ────────────────────────────────────────────────
	let courtSideKey = $derived(`referee_side_${matchState.matchId}`);
	let manualChangeCountKey = $derived(`referee_changecount_${matchState.matchId}`);
	let sideAStartsLeft = $state(true);

	let manualChangeCount = $state(0);

	onMount(() => {
		const stored = loadJsonFromLocalStorage(courtSideKey, courtSideSchema);
		if (stored === 'right') setSideAStartsLeft(false);
		else if (stored === 'left') setSideAStartsLeft(true);

		manualChangeCount =
			loadJsonFromLocalStorage(manualChangeCountKey, manualChangeCountSchema) ?? 0;
	});

	function setSideAStartsLeft(val: boolean) {
		sideAStartsLeft = val;
		saveJsonToLocalStorage(courtSideKey, courtSideSchema, val ? 'left' : 'right');
	}

	function doChangeEnds() {
		manualChangeCount += 1;
		saveJsonToLocalStorage(manualChangeCountKey, manualChangeCountSchema, manualChangeCount);
	}

	let sideAIsLeft = $derived(manualChangeCount % 2 === 0 ? sideAStartsLeft : !sideAStartsLeft);

	let initialServerPlayerId = $state('');
	let initialReceiverPlayerId = $state('');

	let leftSide = $derived(sideAIsLeft ? ('A' as const) : ('B' as const));
	let rightSide = $derived(sideAIsLeft ? ('B' as const) : ('A' as const));
	let leftSideName = $derived(sideAIsLeft ? sideAName : sideBName);
	let rightSideName = $derived(sideAIsLeft ? sideBName : sideAName);
	let leftSidePlayers = $derived(sideAIsLeft ? sideAPlayers : sideBPlayers);
	let rightSidePlayers = $derived(sideAIsLeft ? sideBPlayers : sideAPlayers);

	let leftAccent = $derived<'pink' | 'cyan'>(leftSide === 'A' ? 'pink' : 'cyan');
	let rightAccent = $derived<'pink' | 'cyan'>(leftSide === 'A' ? 'cyan' : 'pink');
</script>

{#snippet scoreCard(
	side: 'A' | 'B',
	name: string,
	teamName: string | null | undefined,
	score: number,
	accent: 'pink' | 'cyan',
	serviceActive: boolean
)}
	<Card
		class={cn(
			serviceActive && ['border-2', accent === 'pink' ? 'border-pink-500' : 'border-cyan-500']
		)}
		innerClass="flex flex-col h-full"
	>
		<p class="grow text-sm font-medium text-muted-foreground">{name}</p>
		{#if teamName}
			<p class="text-xs text-muted">{teamName}</p>
		{/if}
		<p class="mt-1 text-5xl leading-none font-bold tabular-nums sm:text-7xl">{score}</p>
		<div class="mt-4">
			<LongPressButton
				type="button"
				class={cn(
					'h-20 w-full rounded-2xl text-2xl font-bold text-white active:scale-95 disabled:bg-zinc-200 disabled:text-muted',
					accent === 'pink' ? 'bg-pink-600 hover:bg-pink-700' : 'bg-cyan-600 hover:bg-cyan-700'
				)}
				disabled={matchState.status !== 'playing' || isScoringLocked || scoreActionPending}
				onclick={() => applyScoreAction(() => rallyWonCommand({ side }))}
				onLongPress={() => applyScoreAction(() => rallyWonCommand({ side }))}
				onShortPress={() => toast.info('得点を記録するには長押ししてください')}
			>
				+1
			</LongPressButton>
		</div>
	</Card>
{/snippet}

<svelte:head>
	<title>スコア入力 | 東大リーグ団体戦</title>
</svelte:head>

<div class="grid gap-4">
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
		<Card>
			<h2 class="mb-3 font-semibold">
				{matchState.status === 'scheduled' ? '試合開始' : '次ゲーム開始'}
			</h2>

			<div class="mb-4">
				<CourtSideToggle
					leftTeamName={leftSidePlayers[0]?.teamName}
					rightTeamName={rightSidePlayers[0]?.teamName}
					leftPlayers={leftSidePlayers.map((p) => p.name)}
					rightPlayers={rightSidePlayers.map((p) => p.name)}
					accentLeft={leftAccent}
					accentRight={rightAccent}
					label="エンドを入れ替える"
					ontoggle={doChangeEnds}
				/>
			</div>

			{#if matchState.status === 'scheduled'}
				<form {...enhancedStart} class="grid gap-3 sm:grid-cols-2">
					<label class="grid gap-1">
						<span class="text-xs font-medium text-muted-foreground">1st サーバー</span>
						<AppSelect
							name={start.fields.initialServerPlayerId.as('select').name}
							bind:value={initialServerPlayerId}
							items={allPlayerItems}
							required
						/>
					</label>
					<label class="grid gap-1">
						<span class="text-xs font-medium text-muted-foreground">1st レシーバー</span>
						<AppSelect
							name={start.fields.initialReceiverPlayerId.as('select').name}
							bind:value={initialReceiverPlayerId}
							items={bFirstPlayerItems}
							required
						/>
					</label>
					<div class="sm:col-span-2">
						<AppButton type="submit">開始</AppButton>
					</div>
				</form>
			{:else}
				<form {...enhancedStartGame} class="grid gap-3 sm:grid-cols-2">
					<input {...startGame.fields.gameNo.as('hidden', matchState.currentGameNo.toString())} />
					<label class="grid gap-1">
						<span class="text-xs font-medium text-muted-foreground">1st サーバー</span>
						<AppSelect
							name={startGame.fields.initialServerPlayerId.as('select').name}
							bind:value={initialServerPlayerId}
							items={allPlayerItems}
							required
						/>
					</label>
					<label class="grid gap-1">
						<span class="text-xs font-medium text-muted-foreground">1st レシーバー</span>
						<AppSelect
							name={startGame.fields.initialReceiverPlayerId.as('select').name}
							bind:value={initialReceiverPlayerId}
							items={bFirstPlayerItems}
							required
						/>
					</label>
					<div class="sm:col-span-2">
						<AppButton
							class="rounded-xl bg-zinc-950 px-6 py-2.5 text-sm font-medium text-white hover:bg-zinc-800"
							type="submit"
						>
							開始
						</AppButton>
					</div>
				</form>
			{/if}
		</Card>
	{/if}

	<!-- Score + tap buttons -->
	<div class="grid grid-cols-2 gap-3">
		{@render scoreCard(
			leftSide,
			leftSideName,
			leftSidePlayers[0]?.teamName,
			currentGame?.score[leftSide] ?? 0,
			leftAccent,
			matchState.service?.servingSide === leftSide
		)}
		{@render scoreCard(
			rightSide,
			rightSideName,
			rightSidePlayers[0]?.teamName,
			currentGame?.score[rightSide] ?? 0,
			rightAccent,
			matchState.service?.servingSide === rightSide
		)}
	</div>

	<!-- Change-of-ends -->
	<CourtSideToggle ontoggle={doChangeEnds} />
	<!-- Undo button -->
	<AppButton
		class="flex w-full flex-col rounded-xl bg-zinc-950 px-3 py-2.5 text-left text-sm font-medium text-white hover:bg-zinc-800 disabled:bg-zinc-200 disabled:text-muted disabled:opacity-50"
		type="button"
		disabled={!lastUndoableEvent || isScoringLocked || scoreActionPending}
		onclick={() => applyScoreAction(() => undoCommand())}
	>
		<span class="flex items-center gap-1 text-xs text-zinc-300">
			<Undo2 class="size-3" />取り消し
		</span>
		<span class="block leading-tight wrap-break-word">
			{lastUndoableEvent ? undoLabel(lastUndoableEvent) : '—'}
		</span>
	</AppButton>

	<!-- Court diagram -->
	<RefereeCourtDiagram
		service={matchState.service}
		{sideAIsLeft}
		{leftAccent}
		{rightAccent}
		{leftSidePlayers}
		{rightSidePlayers}
		players={data.players}
	/>

	<!-- Scoresheet -->
	<RefereeScoresheet events={matchEvents} games={matchState.games} players={data.players} />

	<!-- Advanced controls -->
	{#if !isScoringLocked}
		<RefereeAdvancedControls {sideAName} {sideBName} {applyScoreAction} />
	{/if}

	<!-- Event log -->
	<RefereeEventLog events={matchEvents} />
</div>
