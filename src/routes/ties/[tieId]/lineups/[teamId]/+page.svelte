<script lang="ts">
	import { resolve } from '$app/paths';
	import type { EntityOption } from '#lib/types/entities.ts';
	import { ArrowLeft } from '@lucide/svelte';
	import Card from '#lib/components/ui/Card.svelte';
	import Callout from '#lib/components/ui/Callout.svelte';
	import AppButton from '#lib/components/ui/AppButton.svelte';
	import { RUBBER_DEFINITIONS, type RubberCode } from '#lib/domain/tokyoLeague.ts';
	import { rubberLabel, submissionStatusLabel } from '#lib/domain/tokyoLeagueLabels.ts';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import type { PageProps } from './$types';
	import {
		lineupStatusBadgeClass,
		filteredPlayers as _filteredPlayers,
		slotLabel,
		savedPlayerValue
	} from './lineupHelpers';
	import LineupForm from './LineupForm.svelte';
	import RealtimeSync from '#lib/components/RealtimeSync.svelte';
	import { refreshAll } from '$app/navigation';
	import { shouldRefreshTieLineups } from '#lib/realtime/updates.ts';
	import { tieChannel } from '#lib/realtime/channels.ts';
	import { onMount } from 'svelte';
	import {
		clearLocalLineupDraft,
		loadLocalLineupDraft,
		saveLocalLineupDraft
	} from '../lineupDraftStorage';
	import { useLineupClock } from '#lib/utils/lineupCountdown.svelte.ts';
	import { formatDurationMin } from '#lib/utils/timeOfDay.ts';
	import { cn } from '#lib/utils/cn.ts';

	let { data }: PageProps = $props();

	type Player = EntityOption & { gender: string };
	type Item = { rubberCode: string; player1Id: string | null; player2Id: string | null };
	type DraftItem = { rubberCode: string; player1Id: string | null; player2Id: string | null };

	let status = $derived(data.submission?.status ?? null);
	let isLocked = $derived(status === 'locked' || status === 'revealed');
	let isSubmitted = $derived(status === 'submitted');

	const savedValue = (code: string, order: 1 | 2) => savedPlayerValue(code, order, data.items);

	const playerName = (id: string) => data.players.find((p: Player) => p.id === id)?.name ?? id;

	const statusBadgeClass = lineupStatusBadgeClass;
	let draftItems = $state(initialDraftItems());
	// この端末に、現在表示中の内容(提出済み内容)と異なる下書きが見つかった場合にセットする。
	// 見つかった時点では自動適用せず、ユーザーが選ぶまでバナーで待機する。
	let pendingLocalDraft: DraftItem[] | null = $state(null);

	function draftItemsEqual(a: DraftItem[], b: DraftItem[]): boolean {
		if (a.length !== b.length) return false;
		return a.every((item, i) => {
			const other = b[i];

			return (
				other !== undefined &&
				item.rubberCode === other.rubberCode &&
				item.player1Id === other.player1Id &&
				item.player2Id === other.player2Id
			);
		});
	}

	function filteredPlayers(discipline: string, order: 1 | 2): Player[] {
		return _filteredPlayers(discipline, order, data.players);
	}

	function initialDraftItems(): DraftItem[] {
		return RUBBER_DEFINITIONS.map((rubber) => ({
			rubberCode: rubber.code,
			player1Id: savedValue(rubber.code, 1),
			player2Id: savedValue(rubber.code, 2)
		}));
	}

	function draftValue(code: RubberCode, order: 1 | 2) {
		const item = draftItems.find((draftItem) => draftItem.rubberCode === code);
		return order === 1 ? (item?.player1Id ?? '') : (item?.player2Id ?? '');
	}

	// 選択が変わるたびに端末へ自動保存する。
	function handleDraftChange(items: DraftItem[]) {
		draftItems = items;
		saveLocalLineupDraft(data.tie.id, data.team.id, items);
	}

	function applyPendingLocalDraft() {
		if (!pendingLocalDraft) return;
		draftItems = pendingLocalDraft;
		pendingLocalDraft = null;
	}

	function discardPendingLocalDraft() {
		clearLocalLineupDraft(data.tie.id, data.team.id);
		pendingLocalDraft = null;
	}

	onMount(() => {
		const localDraft = loadLocalLineupDraft(data.tie.id, data.team.id);
		if (!localDraft) return;

		// 提出済み内容と同一なら復元の余地がないため何もしない
		if (draftItemsEqual(localDraft, draftItems)) return;

		// 提出済み内容と異なる下書きは、他端末からの提出等で古くなっている可能性があるため
		// 自動適用せず、ユーザーに選んでもらう
		pendingLocalDraft = localDraft;
	});

	const { remainingMin: calcRemainingMin } = useLineupClock(() => data.tournamentDate);
	let remainingMin = $derived(
		data.tie.lineupDueAt && !isLocked ? calcRemainingMin(data.tie.lineupDueAt) : null
	);
</script>

<svelte:head>
	<title>{data.team.name} オーダー入力 | 東大リーグ団体戦</title>
</svelte:head>

{#snippet headerActions()}
	<!-- 運営のロック/公開/期限変更を即時反映する。下書き(draftItems)はローカル $state なので refresh では消えない -->
	<RealtimeSync
		topics={['schedule']}
		refresh={() => refreshAll()}
		shouldRefresh={(update) => shouldRefreshTieLineups(update, data.tie.id)}
		pollInterval={15000}
		channel={tieChannel(data.tie.id)}
	/>
{/snippet}

<!-- Header -->
<header>
	<a
		class="flex items-center text-sm text-muted-foreground hover:text-zinc-700"
		href={data.user?.role === 'admin'
			? resolve('/ties/[tieId]', { tieId: data.tie.id })
			: resolve('live/tasks')}
	>
		<ArrowLeft class="size-3" />
		{#if data.user?.role === 'admin'}
			{data.tie.tieCode}
		{:else}
			オーダー/審判
		{/if}
	</a>
	<PageHeader
		title={data.team.name}
		description={data.opponentTeam ? `vs ${data.opponentTeam.name}` : 'オーダー入力'}
		actions={headerActions}
	/>
	<div class="mt-2 flex items-center gap-3">
		<span
			class={cn('inline-flex rounded-full px-3 py-1 text-sm font-medium', statusBadgeClass(status))}
		>
			{submissionStatusLabel(status)}
		</span>
		{#if remainingMin !== null}
			<span
				class={cn(
					'text-xs',
					remainingMin <= 0
						? 'text-muted-foreground'
						: remainingMin <= 1
							? 'font-medium text-red-600'
							: remainingMin <= 5
								? 'text-amber-600'
								: 'text-muted-foreground'
				)}
			>
				{remainingMin > 0 ? `あと ${formatDurationMin(remainingMin)}` : '期限超過'}
			</span>
		{/if}
	</div>
</header>

<!-- Locked/revealed: read-only display -->
{#if isLocked}
	<Card class="overflow-hidden" flush>
		<div class="border-b border-border-subtle px-5 py-4">
			<p class="text-sm text-muted-foreground">
				{status === 'revealed'
					? 'オーダーが公開されました。'
					: 'オーダーは承認済みです。変更する場合は運営にお問い合わせください。'}
			</p>
		</div>
		<div class="divide-y divide-zinc-100">
			{#each RUBBER_DEFINITIONS as rubber (rubber.code)}
				{const item = $derived(data.items.find((i: Item) => i.rubberCode === rubber.code))}
				<div class="grid grid-cols-[8rem_1fr] gap-3 px-5 py-3.5">
					<p class="pt-0.5 text-xs font-medium text-muted-foreground">{rubberLabel(rubber.code)}</p>
					<div class="space-y-0.5">
						{#if item?.player1Id}
							<p class="text-sm">{playerName(item.player1Id)}</p>
						{:else}
							<p class="text-sm text-muted">未入力</p>
						{/if}
						{#if item?.player2Id}
							<p class="text-sm">{playerName(item.player2Id)}</p>
						{/if}
					</div>
				</div>
			{/each}
		</div>
	</Card>
{:else}
	{#if pendingLocalDraft}
		<Callout variant="warning">
			<div class="flex flex-wrap items-center justify-between gap-3">
				<p>この端末に、現在表示中の内容とは異なる下書きが保存されています。読み込みますか?</p>
				<div class="flex shrink-0 gap-2">
					<AppButton type="button" variant="secondary" size="sm" onclick={discardPendingLocalDraft}>
						破棄する
					</AppButton>
					<AppButton type="button" size="sm" onclick={applyPendingLocalDraft}
						>下書きを読み込む</AppButton
					>
				</div>
			</div>
		</Callout>
	{/if}

	{#if isSubmitted}
		<div class="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800">
			提出済みです。変更する場合はそのまま編集して再提出してください。
		</div>
	{/if}

	{#if data.players.length === 0}
		<div class="rounded-2xl border border-border bg-white p-8 text-center">
			<p class="text-sm text-muted">選手が登録されていません</p>
		</div>
	{:else}
		<Card class="overflow-hidden" flush>
			<LineupForm
				rubberDefinitions={RUBBER_DEFINITIONS}
				{draftValue}
				{filteredPlayers}
				{slotLabel}
				{rubberLabel}
				onDraftChange={handleDraftChange}
				tieId={data.tie.id}
				teamId={data.team.id}
			/>
		</Card>
	{/if}
{/if}
