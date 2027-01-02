<script lang="ts">
	import { tableHeadCell } from '#lib/components/ui/tableStyles.ts';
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
	import { LiveCollection } from '#lib/live/index.ts';
	import type { RealtimeApplyResult } from '#lib/realtime/queryFlow.ts';
	import { hasScoreUpdate } from '#lib/realtime/channels.ts';
	import { errorMessage } from '#lib/utils/errorMessage.ts';
	import { tieMachine } from '#lib/domain/tieProgress.ts';
	import { buildRubberScorePatch } from '#lib/realtime/scorePatch.ts';
	import {
		shouldRefreshTieHeaderData,
		shouldRefreshTieLiveRubbers,
		shouldRefreshTieLineups,
		type RealtimeUpdate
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

	// 種目の得点。リアルタイムで届いた試合状態を lastSeqNo つきで重ねる
	const liveRubbers = new LiveCollection({
		getServerItems: () => adminData.liveRubbers,
		getId: (r) => r.matchId ?? r.id,
		getVersion: (r) => r.lastSeqNo
	});

	function toRubberRow(rubber: (typeof rubbers)[number]): RubberRow {
		const live = liveRubbers.items.find((r) => r.id === rubber.id);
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
			winnerSide: live?.winnerSide ?? rubber.winnerSide,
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
	// どのボタンを出すかは、サーバーが断るかどうかと同じ表(tieMachine)で決める
	let canStart = $derived(tieMachine.can(tie.status, 'start') && bothLineupsApproved);
	let canUnstart = $derived(
		tieMachine.can(tie.status, 'unstart') &&
			rubbers.every((rubber) => rubber.status === 'scheduled')
	);
	let canConfirm = $derived(tieMachine.can(tie.status, 'confirm'));
	let canCutoffTie = $derived(tie.status === 'playing' && !!tie.winnerTeamId);
	let realtimeTopics = $derived(
		tie.status === 'playing' ? (['score', 'schedule'] as const) : (['schedule'] as const)
	);

	// Workflow steps: 1=lineup_submit, 2=review, 3=start, 4=playing, 5=confirm
	let currentStep = $derived(getCurrentWorkflowStep(tie.status, bothLineupsApproved));

	let editing = $state(false);

	async function refreshAdminPage() {
		await tieAdminQuery.refresh();
		liveRubbers.prune();
	}

	// 操作のコマンドは、変わった画面のデータを応答に載せて返す(tie.remote.ts)ので読み直さない
	async function run(fn: () => Promise<void>) {
		try {
			await fn();
			liveRubbers.prune();
		} catch (err) {
			toast.error(errorMessage(err, '操作に失敗しました'));
		}
	}

	function applyAdminUpdate(update: RealtimeUpdate): RealtimeApplyResult {
		if (update.topics.includes('score') && hasScoreUpdate(update.data)) {
			const state = update.data.score.state;
			return liveRubbers.apply(state.matchId, buildRubberScorePatch(state));
		}
		const matchIds = rubbers.map((rubber) => rubber.matchId).filter((id): id is string => !!id);
		return shouldRefreshTieHeaderData(update, tie.id) ||
			shouldRefreshTieLineups(update, tie.id) ||
			shouldRefreshTieLiveRubbers(update, tie.id, matchIds)
			? 'refresh'
			: 'ignore';
	}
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
					<Badge tone="warning">変更あり</Badge>
				{/if}
			</div>
			<RealtimeSync
				topics={realtimeTopics}
				refresh={refreshAdminPage}
				applyUpdate={applyAdminUpdate}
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
						class="mt-1 text-2xs font-normal text-success"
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
		href={resolve('ties')}
	>
		<ArrowLeft class="size-3" /> 対戦一覧
	</a>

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
{#if canStart || canUnstart || canConfirm || canCutoffTie}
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
	</div>
{/if}

<!-- Info / edit panel -->
<Card>
	{#snippet header()}
		<h2 class="text-xs font-normal tracking-wide text-muted">詳細情報</h2>
		{#if !editing}
			<AppButton size="sm" variant="secondary" onclick={() => (editing = true)}>編集</AppButton>
		{/if}
	{/snippet}

	{#if editing}
		<TieEditForm
			{tie}
			id={tie.id}
			{teams}
			updates={[tieAdminQuery]}
			onSaved={() => {
				editing = false;
				liveRubbers.prune();
			}}
		>
			<div class="flex items-center gap-3 pt-1">
				<AppButton type="submit" variant="primary">保存</AppButton>

				<AppButton type="button" variant="secondary" onclick={() => (editing = false)}>
					キャンセル
				</AppButton>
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
		<th class={tableHeadCell({ class: 'w-24' })}>状態</th>
		<th class={tableHeadCell({ class: 'w-32' })}>操作</th>
	{/snippet}

	{#snippet rubberExtraCell(row: RubberRow)}
		<TieRubberActionCells
			{row}
			teamAName={teamName(tie.teamAId)}
			teamBName={teamName(tie.teamBId)}
			onChanged={() => liveRubbers.prune()}
		/>
	{/snippet}

	<Card flush class="overflow-hidden">
		{#snippet header()}
			<h2 class="font-bold">種目別結果</h2>
		{/snippet}
		<TieRubberList
			rubbers={rubbers.map(toRubberRow)}
			teamAName={teamName(tie.teamAId)}
			teamBName={teamName(tie.teamBId)}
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

<!-- 取り返しのつかない操作は、ほかの操作から離して一番下に置く -->
<div class="flex justify-end border-t border-border-subtle pt-4">
	<ConfirmDialog
		confirmPayload={() => forceDelete}
		onConfirm={async (payload) => {
			await deleteTie({ force: Boolean(payload) });
			forceDelete = false;
			await goto(resolve('ties'));
		}}
		triggerLabel="対戦を削除"
		triggerVariant="dangerLink"
		triggerSize="sm"
		title="対戦を削除しますか？"
		description={`「${tie.tieCode}」を削除します。種目やオーダーのデータもすべて削除されます。この操作は取り消せません。`}
		confirmVariant="danger"
		confirmLabel="削除する"
	>
		<div class="mt-4 rounded-element border border-danger-border bg-danger-bg/60 p-3">
			<AppCheckbox bind:checked={forceDelete} label="強制削除する" variant="danger" />
		</div>
	</ConfirmDialog>
</div>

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
