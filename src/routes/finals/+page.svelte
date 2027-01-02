<script lang="ts">
	import Skeleton from '#lib/components/ui/Skeleton.svelte';
	import { errorMessage } from '#lib/utils/errorMessage.ts';
	import AppButton from '#lib/components/ui/AppButton.svelte';
	import AppTabs from '#lib/components/ui/AppTabs.svelte';
	import Card from '#lib/components/ui/Card.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import { Trophy } from '@lucide/svelte';
	import { toast } from 'svelte-sonner';
	import RealtimeSync from '#lib/components/RealtimeSync.svelte';
	import { shouldRefreshFinalsPage } from '#lib/realtime/updates.ts';
	import {
		generateFifthPlace,
		generateFinals,
		generateSemifinals,
		getFinalsData
	} from './finals.remote';
	import {
		SELECTION_SLOTS,
		canGenerateFifthPlace,
		canGenerateSemifinals,
		canGenerateFinals,
		getFifthPlaceHint,
		getSemifinalsHint,
		isSuggestionMismatch,
		seedSelection,
		teamSelectItems,
		type SemifinalSelection
	} from './finalsHelpers';
	import FinalsMatchupSelect, { type FinalsTeamSlot } from './FinalsMatchupSelect.svelte';
	import FinalsTieSection from './FinalsTieSection.svelte';

	const finalsData = getFinalsData();

	const orderedCodes = ['X-1', 'X-2', 'X-3', 'X-4', 'X-5'];

	// ユーザーが選び直した枠だけを保持する。未操作の枠は候補(既存カード → 順位からの自動提案)を
	// そのまま表示するので、データ更新時に $effect で同期し直す必要がない。
	let selectionOverrides = $state<Partial<SemifinalSelection>>({});
	let suggestions = $derived(finalsData.current?.semifinalSuggestions ?? []);
	let semifinalSelection: SemifinalSelection = $derived({
		...seedSelection(finalsData.current?.ties ?? [], suggestions),
		...selectionOverrides
	});

	let selectionTab = $state<'semifinal' | 'fifth_place' | 'final'>('semifinal');

	let orderedTies = $derived(
		orderedCodes
			.map((code) => finalsData.current?.ties.find((tie) => tie.tieCode === code))
			.filter((tie) => !!tie)
	);
	let finalsTeams = $derived(finalsData.current?.teams ?? []);

	let semifinalsCanGenerate = $derived(
		finalsData.current ? canGenerateSemifinals(semifinalSelection) : false
	);
	let semifinalsHint = $derived(finalsData.current ? getSemifinalsHint(semifinalSelection) : null);
	let fifthPlaceCanGenerate = $derived(
		finalsData.current ? canGenerateFifthPlace(semifinalSelection) : false
	);
	let fifthPlaceHint = $derived(finalsData.current ? getFifthPlaceHint(semifinalSelection) : null);

	let finalsCanGenerate = $derived(
		canGenerateFinals(
			orderedTies.find((t) => t.tieCode === 'X-1'),
			orderedTies.find((t) => t.tieCode === 'X-2')
		)
	);
	let selectionTabItems = $derived([
		{ value: 'semifinal', label: '準決勝' },
		{ value: 'fifth_place', label: '5位決定戦' },
		...(finalsCanGenerate ? [{ value: 'final', label: '決勝・3位決定戦' }] : [])
	]);

	let teamItems = $derived.by(() => {
		const standingA = finalsData.current?.standingA ?? [];
		const standingB = finalsData.current?.standingB ?? [];
		const all = [...standingA, ...standingB];
		return {
			A: teamSelectItems(finalsTeams, 'A', standingA, all),
			B: teamSelectItems(finalsTeams, 'B', standingB, all)
		};
	});

	/** 1 枠分のチーム選択(選択値・選択肢・推奨候補との違い) */
	function teamSlot(tieCode: string, side: 'A' | 'B'): FinalsTeamSlot {
		const slot = SELECTION_SLOTS.find((s) => s.tieCode === tieCode && s.side === side);
		if (!slot) throw new Error(`Unknown slot ${tieCode} ${side}`);
		const value = semifinalSelection[slot.key];
		return {
			name: slot.key.replace(/Id$/, ''),
			value,
			items: teamItems[side],
			placeholder: side === 'A' ? 'Aリーグ枠' : 'Bリーグ枠',
			mismatch: isSuggestionMismatch(suggestions, tieCode, side, value),
			onselect: (teamId) => {
				selectionOverrides[slot.key] = teamId;
			}
		};
	}

	async function runGenerate(generate: () => Promise<{ message?: string } | undefined>) {
		try {
			// 組み合わせは生成の応答に載って届く(finals.remote.ts)
			const result = await generate();
			if (result?.message) toast.success(result.message);
		} catch (e) {
			toast.error(errorMessage(e, '組み合わせの作成に失敗しました'));
		}
	}
</script>

<svelte:head>
	<title>決勝トーナメント | 東大リーグ団体戦</title>
</svelte:head>

{#snippet headerActions()}
	<RealtimeSync
		topics={['finals', 'schedule']}
		refresh={() => finalsData.refresh()}
		shouldRefresh={(update) => {
			const tieIds = finalsData.current?.ties.map((tie) => tie.id) ?? [];
			return shouldRefreshFinalsPage(update, tieIds);
		}}
	/>
{/snippet}

<PageHeader title="決勝トーナメント" actions={headerActions} />

{#if finalsData.current}
	<Card>
		{#snippet header()}
			<h2 class="font-bold">試合生成</h2>
		{/snippet}

		<AppTabs bind:value={selectionTab} items={selectionTabItems} />

		{#if selectionTab !== 'final'}
			<p class="my-4 text-xs text-muted-foreground">暫定順位から候補を入力済みです</p>
		{/if}

		{#if selectionTab === 'semifinal'}
			<div class="mt-4 grid gap-4 lg:grid-cols-2">
				<FinalsMatchupSelect label="準決勝1" a={teamSlot('X-1', 'A')} b={teamSlot('X-1', 'B')} />
				<FinalsMatchupSelect label="準決勝2" a={teamSlot('X-2', 'A')} b={teamSlot('X-2', 'B')} />
			</div>

			<div
				class="mt-4 flex flex-col gap-2 border-t border-border-subtle pt-4 sm:flex-row sm:items-center sm:justify-between"
			>
				<AppButton
					disabled={!semifinalsCanGenerate}
					onclick={() =>
						runGenerate(() =>
							generateSemifinals({
								x1TeamAId: semifinalSelection.x1TeamAId,
								x1TeamBId: semifinalSelection.x1TeamBId,
								x2TeamAId: semifinalSelection.x2TeamAId,
								x2TeamBId: semifinalSelection.x2TeamBId
							})
						)}
				>
					準決勝生成
				</AppButton>
				{#if semifinalsHint}
					<p class="text-xs text-muted">{semifinalsHint}</p>
				{/if}
			</div>
		{:else if selectionTab === 'fifth_place'}
			<FinalsMatchupSelect
				label="5位決定戦"
				class="mt-4 max-w-xl"
				a={teamSlot('X-3', 'A')}
				b={teamSlot('X-3', 'B')}
			/>

			<div
				class="mt-4 flex flex-col gap-2 border-t border-border-subtle pt-4 sm:flex-row sm:items-center sm:justify-between"
			>
				<AppButton
					disabled={!fifthPlaceCanGenerate}
					onclick={() =>
						runGenerate(() =>
							generateFifthPlace({
								x3TeamAId: semifinalSelection.x3TeamAId,
								x3TeamBId: semifinalSelection.x3TeamBId
							})
						)}
				>
					5位決定戦生成
				</AppButton>
				{#if fifthPlaceHint}
					<p class="text-xs text-muted">{fifthPlaceHint}</p>
				{/if}
			</div>
		{:else if selectionTab === 'final'}
			<div class="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
				<p class="text-xs text-muted-foreground">
					準決勝の結果が確定しました。決勝・3位決定戦を生成できます。
				</p>
				<AppButton onclick={() => runGenerate(() => generateFinals())}>
					決勝・3位決定戦生成
				</AppButton>
			</div>
		{/if}
	</Card>
{/if}

{#if finalsData.current === null}
	<div class="space-y-1.5" role="status" aria-label="読み込み中">
		{#each [0, 1, 2, 3, 4] as i (i)}
			<div class="space-y-2 rounded-element border border-border-subtle bg-surface p-4">
				<Skeleton class="h-2.5 w-24" />
				<div class="flex items-center justify-between gap-2">
					<Skeleton class="h-4 w-36" />
					<Skeleton shape="block" class="h-6 w-10" />
				</div>
				<Skeleton class="h-2.5 w-16" />
			</div>
		{/each}
	</div>
{:else if orderedTies.length === 0}
	<EmptyState message="予選順位から準決勝・5位決定戦を生成してください">
		<Trophy class="mx-auto mb-3 h-8 w-8 text-zinc-300" />
	</EmptyState>
{:else}
	{const semis = $derived(
		orderedTies.filter((t) => t.phase === 'semifinal' || t.phase === 'fifth_place')
	)}
	{const finals = $derived(
		orderedTies.filter((t) => t.phase === 'final' || t.phase === 'third_place')
	)}

	<FinalsTieSection
		label="準決勝 / 5位決定戦"
		ties={semis}
		teams={finalsTeams}
		updates={[finalsData]}
	/>
	<FinalsTieSection
		label="決勝 / 3位決定戦"
		ties={finals}
		teams={finalsTeams}
		updates={[finalsData]}
	/>
{/if}
