<script lang="ts">
	import RealtimeSync from '#lib/components/RealtimeSync.svelte';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { goto } from '$app/navigation';
	import AppButton from '#lib/components/ui/AppButton.svelte';
	import AppCheckbox from '#lib/components/ui/AppCheckbox.svelte';
	import Badge from '#lib/components/ui/Badge.svelte';
	import Card from '#lib/components/ui/Card.svelte';
	import ConfirmDialog from '#lib/components/ui/ConfirmDialog.svelte';
	import IconMeta from '#lib/components/ui/IconMeta.svelte';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import StatusBadge from '#lib/components/StatusBadge.svelte';
	import type { EntityOption as TeamOption, RubberRow } from '#lib/types/entities.ts';
	import { ArrowLeft, Award } from '@lucide/svelte';
	import { toast } from 'svelte-sonner';
	import TieEditForm from '#lib/components/TieEditForm.svelte';
	import {
		confirmTie,
		cutoffTie,
		deleteTie,
		getTieAdminPage,
		lockLineup,
		startTie,
		unlockLineup,
		unstartTie
	} from './tie.remote';
	import { getCurrentWorkflowStep } from './tiePageHelpers';
	import TieWorkflowStepper from './TieWorkflowStepper.svelte';
	import TieInfoDetails from './TieInfoDetails.svelte';
	import TieLineupPanel from './TieLineupPanel.svelte';
	import TieRubberActionCells from './TieRubberActionCells.svelte';
	import TieRubberList from '#lib/components/TieRubberList.svelte';
	import TieNotifyPanel from '#lib/components/TieNotifyPanel.svelte';
	import { PatchCollection } from '#lib/optimistic/index.ts';
	import { createRealtimeQueryFlow } from '#lib/realtime/queryFlow.ts';
	import { hasScoreUpdate } from '#lib/realtime/channels.ts';
	import { buildRubberScorePatch } from '#lib/realtime/scorePatch.ts';
	import {
		shouldRefreshTieHeaderData,
		shouldRefreshTieLiveRubbers,
		shouldRefreshTieLineups
	} from '#lib/realtime/updates.ts';

	const tieId = page.params.tieId!;
	const tieAdminQuery = getTieAdminPage(tieId);
	const initialAdminData = await tieAdminQuery;
	let adminData = $derived(tieAdminQuery.current ?? initialAdminData);
	let tieHeader = $derived(adminData.header);
	let tieLineups = $derived(adminData.lineups);
	let tie = $derived(tieHeader.tie);
	let rubbers = $derived(tieHeader.rubbers);
	let teams = $derived(tieHeader.teams);
	let lineups = $derived(tieLineups.lineups);
	let players = $derived(tieLineups.players);
	let teamA = $derived(tieHeader.teamA);
	let teamB = $derived(tieHeader.teamB);
	let forceDelete = $state(false);

	const teamName = (id: string | null) => teams.find((t) => t.id === id)?.name ?? '未定';
	const playerName = (id: string) => players.find((p) => p.id === id)?.name ?? id;
	const winnerName = (winnerTeamId: string | null) => {
		if (!winnerTeamId) return null;
		if (winnerTeamId === tie.teamAId) return teamA?.name ?? 'A側';
		if (winnerTeamId === tie.teamBId) return teamB?.name ?? 'B側';
		return null;
	};

	const lineupBySide = (side: 'A' | 'B') => lineups.find((l) => l.submission.side === side);
	const lineupPlayers = (rubberCode: string, side: 'A' | 'B') => {
		const sub = lineupBySide(side);
		if (!sub) return [];
		const item = sub.items.find((i) => i.rubberCode === rubberCode);
		return [item?.player1Id, item?.player2Id].filter((id): id is string => !!id);
	};

	const liveScorePatches = new PatchCollection({
		getServerItems: () => adminData.liveRubbers,
		getId: (r) => r.matchId ?? r.id
	});

	function toRubberRow(rubber: (typeof rubbers)[number]): RubberRow {
		const liveBase = adminData.liveRubbers.find((r) => r.id === rubber.id);
		const patch = rubber.matchId ? liveScorePatches.get(rubber.matchId) : undefined;
		const live = liveBase && patch ? { ...liveBase, ...patch } : liveBase;
		const status = live?.status ?? rubber.status;
		const statusSrc = live?.matchStatus ?? status;
		return {
			id: rubber.id,
			code: rubber.code,
			matchId: rubber.matchId,
			status,
			matchStatus: statusSrc,
			refereeName: rubber.refereeName,
			winnerConfirmedAt: rubber.winnerConfirmedAt,
			winnerConfirmedBySide: rubber.winnerConfirmedBySide,
			winnerSide: patch?.winnerSide ?? rubber.winnerSide,
			playersA: lineupPlayers(rubber.code, 'A').map(playerName),
			playersB: lineupPlayers(rubber.code, 'B').map(playerName),
			loserLabel: statusSrc === 'forfeited' ? '棄権' : statusSrc === 'retired' ? 'リタイア' : null,
			gamesScore: live?.gamesScore ?? null,
			gameDetails: live?.gameDetails ?? []
		};
	}

	let bothLineupsApproved = $derived(
		['locked', 'revealed'].includes(lineupBySide('A')?.submission.status ?? '') &&
			['locked', 'revealed'].includes(lineupBySide('B')?.submission.status ?? '')
	);
	let canStart = $derived(tie.status === 'lineup_submitted' && bothLineupsApproved);
	let canUnstart = $derived(
		tie.status === 'playing' && rubbers.every((rubber) => rubber.status === 'scheduled')
	);
	let canConfirm = $derived(tie.status === 'finished');
	let canCutoffTie = $derived(tie.status === 'playing' && !!tie.winnerTeamId);
	let realtimeTopics = $derived(
		tie.status === 'playing' ? (['score', 'schedule'] as const) : (['schedule'] as const)
	);

	// Workflow steps: 1=lineup_submit, 2=review, 3=start, 4=playing, 5=confirm
	let currentStep = $derived(getCurrentWorkflowStep(tie.status, bothLineupsApproved));

	let editing = $state(false);

	async function refreshAdminPage() {
		const snapshot = liveScorePatches.snapshot();
		await tieAdminQuery.refresh();
		liveScorePatches.invalidateStale(snapshot);
	}

	async function run(fn: () => Promise<void>) {
		try {
			await fn();
			await refreshAdminPage();
		} catch {
			toast.error('操作に失敗しました');
		}
	}

	const handleAdminUpdate = createRealtimeQueryFlow({
		refresh: refreshAdminPage,
		applyUpdate: (update) => {
			if (update.topics.includes('score') && hasScoreUpdate(update.data)) {
				const state = update.data.score.state;
				const rubber = rubbers.find((rubber) => rubber.matchId === state.matchId);
				if (!rubber) return 'ignore';
				const liveBase = adminData.liveRubbers.find((r) => r.id === rubber.id);
				const currentSeqNo =
					liveScorePatches.get(state.matchId)?.lastSeqNo ?? liveBase?.lastSeqNo ?? 0;
				if (state.lastSeqNo < currentSeqNo) return 'ignore';
				liveScorePatches.apply(state.matchId, buildRubberScorePatch(state));
				return 'applied';
			}
			const matchIds = rubbers.map((rubber) => rubber.matchId).filter((id): id is string => !!id);
			return shouldRefreshTieHeaderData(update, tie.id) ||
				shouldRefreshTieLineups(update, tie.id) ||
				shouldRefreshTieLiveRubbers(update, tie.id, matchIds)
				? 'refresh'
				: 'ignore';
		}
	});
</script>

<svelte:head>
	<title>{tie.tieCode} | 東大リーグ団体戦</title>
</svelte:head>

{#snippet headerActions()}
	<div class="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:items-center">
		<div class="flex items-center justify-between gap-2 sm:contents">
			<div class="flex flex-wrap items-center gap-2">
				<StatusBadge status={tie.status} />
				{#if tie.scheduleChanged}
					<Badge color="amber">変更あり</Badge>
				{/if}
			</div>
			<RealtimeSync
				topics={realtimeTopics}
				onUpdate={(u) => void handleAdminUpdate(u)}
				pollInterval={10000}
			/>
		</div>
		<Card class="flex items-center justify-center gap-3 sm:justify-start">
			<div class="text-center">
				<div class="flex items-center gap-2">
					<span class="text-4xl font-bold tabular-nums">{tie.teamScoreA}</span>
					<span class="text-xl text-muted">-</span>
					<span class="text-4xl font-bold tabular-nums">{tie.teamScoreB}</span>
				</div>
				{#if winnerName(tie.winnerTeamId)}
					<IconMeta
						Icon={Award}
						label="勝者"
						value={winnerName(tie.winnerTeamId)!}
						class="mt-1 text-[11px] font-medium text-emerald-700"
						iconClass="size-3 shrink-0"
					/>
				{/if}
			</div>
		</Card>
	</div>
{/snippet}

<header>
	<a
		class="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-zinc-700"
		href={resolve('ties')}><ArrowLeft class="size-3" /> 対戦一覧</a
	>

	<div class="mt-2">
		<PageHeader
			title={tie.tieCode}
			description={`${teamName(tie.teamAId)} vs ${teamName(tie.teamBId)}`}
			actions={headerActions}
		/>
	</div>
</header>

<!-- Workflow progress -->
<Card class="p-0"><TieWorkflowStepper {currentStep} /></Card>
<!-- Action buttons -->
<div class="flex flex-wrap items-center gap-2">
	{#if canStart}
		<AppButton onclick={() => run(() => startTie())}>対戦を開始</AppButton>
	{/if}

	{#if canUnstart}
		<ConfirmDialog
			onConfirm={() => run(() => unstartTie())}
			triggerLabel="対戦開始を取り消す"
			triggerVariant="secondary"
			title="対戦開始を取り消しますか？"
			description="オーダー公開と作成済みの試合を取り消し、オーダー承認済みの状態に戻します。この操作はまだ得点が入力されていない対戦にのみ行えます。"
			confirmLabel="開始を取り消す"
			confirmVariant="warning"
		/>
	{/if}

	{#if canConfirm}
		<AppButton variant="success" onclick={() => run(() => confirmTie())}>結果を確定</AppButton>
	{/if}

	{#if canCutoffTie}
		<ConfirmDialog
			onConfirm={() => run(() => cutoffTie())}
			triggerLabel="残り種目を打ち切る"
			triggerVariant="warning"
			title="残りの種目をまとめて打ち切りますか？"
			description="3勝が確定しているため、未終了の種目をすべて中止し、対戦を終了状態にします。この操作は取り消せません。"
			confirmLabel="打ち切って終了する"
			confirmVariant="danger"
		/>
	{/if}

	<span class="ml-auto">
		<ConfirmDialog
			confirmPayload={() => forceDelete}
			onConfirm={async (payload) => {
				await deleteTie({ force: Boolean(payload) });
				forceDelete = false;
				goto(resolve('ties'));
			}}
			triggerLabel="対戦を削除"
			triggerClass="text-xs text-red-500 hover:text-red-700 hover:underline"
			triggerVariant="ghost"
			title="対戦を削除しますか？"
			description={`「${tie.tieCode}」を削除します。種目やオーダーのデータもすべて削除されます。この操作は取り消せません。`}
			confirmVariant="danger"
			confirmLabel="削除する"
		>
			<div class="mt-4 rounded-xl border border-red-200 bg-red-50/60 p-3">
				<AppCheckbox bind:checked={forceDelete} label="強制削除する" variant="danger" />
			</div>
		</ConfirmDialog>
	</span>
</div>

<!-- Info / edit panel -->
<Card>
	{#snippet header()}
		<h2 class="text-xs font-medium tracking-wide text-muted">詳細情報</h2>
		{#if !editing}
			<AppButton size="sm" variant="secondary" onclick={() => (editing = true)}>編集</AppButton>
		{/if}
	{/snippet}

	{#if editing}
		<TieEditForm
			{tie}
			id={tie.id}
			{teams}
			onSaved={() => {
				editing = false;
				void refreshAdminPage();
			}}
		>
			<div class="flex items-center gap-3 pt-1">
				<AppButton type="submit" variant="primary">保存</AppButton>

				<AppButton type="button" variant="secondary" onclick={() => (editing = false)}
					>キャンセル</AppButton
				>
			</div>
		</TieEditForm>
	{:else}
		<TieInfoDetails {tie} hasTeams={teams.length > 0} {teamName} />
	{/if}
</Card>

<!-- Steps 1-3: Lineup panels -->
{#if currentStep <= 3}
	<!-- Per-team lineup panels -->
	<div class="grid gap-5 lg:grid-cols-2">
		{@render lineupPanel('A', teamA, tie.teamAId)}
		{@render lineupPanel('B', teamB, tie.teamBId)}
	</div>

	<!-- Steps 4+: Rubber results -->
{:else}
	{#snippet rubberExtraHead()}
		<th class="w-24 px-4 py-3 text-left text-xs font-medium text-muted">状態</th>
		<th class="w-32 px-4 py-3 text-left text-xs font-medium text-muted">操作</th>
	{/snippet}

	{#snippet rubberExtraCell(row: RubberRow)}
		<TieRubberActionCells {row} />
	{/snippet}

	<Card flush class="overflow-hidden">
		{#snippet header()}
			<h2 class="font-semibold">種目別結果</h2>
		{/snippet}
		<TieRubberList
			rubbers={rubbers.map(toRubberRow)}
			teamAName={teamName(tie.teamAId)}
			teamBName={teamName(tie.teamBId)}
			variant="table"
			extraHead={rubberExtraHead}
			extraCell={rubberExtraCell}
		/>
	</Card>
{/if}

<TieNotifyPanel
	{tie}
	teamAName={teamA?.name ?? null}
	teamBName={teamB?.name ?? null}
	rubbers={rubbers.map(toRubberRow)}
/>

{#snippet lineupPanel(side: 'A' | 'B', team: TeamOption | null, teamId: string | null)}
	<TieLineupPanel
		{side}
		{team}
		{teamId}
		tieId={tie.id}
		lineup={lineupBySide(side)}
		{playerName}
		onLock={(id) => run(() => lockLineup({ teamId: id }))}
		onUnlock={(id) => run(() => unlockLineup({ teamId: id }))}
	/>
{/snippet}
