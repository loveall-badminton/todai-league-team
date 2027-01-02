<script lang="ts">
	import { toast } from 'svelte-sonner';
	import AppButton from '#lib/components/ui/AppButton.svelte';
	import AppInput from '#lib/components/ui/AppInput.svelte';
	import AppDialog from '#lib/components/ui/AppDialog.svelte';
	import { rubberLabel } from '#lib/domain/tokyoLeagueLabels.ts';
	import type { RubberRow } from '#lib/types/entities.ts';
	import { errorMessage } from '#lib/utils/errorMessage.ts';
	import { enterPaperResult, getTieAdminPage } from './tie.remote';
	import { paperGamesFromRows, type PaperGameRow } from './tiePageHelpers';

	// システムが止まっていた間に紙のスコアシートで終えた試合の、勝敗とゲームスコアを入力する。
	let {
		row,
		teamAName,
		teamBName,
		onEntered
	}: {
		row: RubberRow;
		teamAName: string;
		teamBName: string;
		/** 入力できたあと。画面のデータは入力の応答に載って届いている */
		onEntered: () => void;
	} = $props();

	const GAME_COUNT = 3;

	let open = $state(false);
	let submitting = $state(false);
	let refereeName = $state('');
	let gameRows = $state<PaperGameRow[]>(emptyRows());

	function emptyRows(): PaperGameRow[] {
		return Array.from({ length: GAME_COUNT }, () => ({ a: '', b: '' }));
	}

	function onOpenChange(next: boolean) {
		if (!next) return;
		refereeName = row.refereeName ?? '';
		gameRows = emptyRows();
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		const games = paperGamesFromRows(gameRows);
		if (typeof games === 'string') {
			toast.error(games);
			return;
		}
		submitting = true;
		try {
			// 対戦画面のデータは、入力の応答に載せて返してもらう
			await enterPaperResult({ matchId: row.matchId!, refereeName, games }).updates(
				getTieAdminPage
			);
			toast.success(`${rubberLabel(row.code)} の結果を入力しました`);
			open = false;
			onEntered();
		} catch (caught) {
			toast.error(errorMessage(caught, '結果を入力できませんでした'));
		} finally {
			submitting = false;
		}
	}
</script>

<AppDialog
	bind:open
	{onOpenChange}
	title={`${rubberLabel(row.code)} の結果を入力`}
	description="紙のスコアシートから各ゲームのスコアを入力します。1点ごとの経過は残りません。スコアシートの審判名と署名を勝者確認として扱います。入力後、運営が承認すると確定します。"
>
	{#snippet trigger(props)}
		<AppButton {...props} type="button" variant="secondary" size="xs">紙の結果を入力</AppButton>
	{/snippet}
	<form class="space-y-4" onsubmit={submit}>
		<div class="grid grid-cols-[5rem_1fr_1fr] items-end gap-2 text-sm">
			<span></span>
			<span class="truncate text-xs font-normal text-muted-emphasis">
				{teamAName}
				<span class="block truncate font-normal text-muted">{row.playersA.join('・')}</span>
			</span>
			<span class="truncate text-xs font-normal text-muted-emphasis">
				{teamBName}
				<span class="block truncate font-normal text-muted">{row.playersB.join('・')}</span>
			</span>
			{#each gameRows as gameRow, index (index)}
				<span class="text-xs text-muted-emphasis">第{index + 1}ゲーム</span>
				<AppInput
					type="number"
					inputmode="numeric"
					min="0"
					bind:value={gameRow.a}
					aria-label={`第${index + 1}ゲーム ${teamAName}`}
				/>
				<AppInput
					type="number"
					inputmode="numeric"
					min="0"
					bind:value={gameRow.b}
					aria-label={`第${index + 1}ゲーム ${teamBName}`}
				/>
			{/each}
		</div>
		<p class="text-xs text-muted">2ゲームで決まった試合は、第3ゲームを空けておきます。</p>
		<label class="grid gap-1">
			<span class="text-xs font-normal text-muted-emphasis">審判名</span>
			<AppInput bind:value={refereeName} required />
		</label>
		<div class="flex justify-end gap-2 pt-1">
			<AppButton type="button" variant="secondary" onclick={() => (open = false)}>
				キャンセル
			</AppButton>
			<AppButton type="submit" disabled={submitting}>入力する</AppButton>
		</div>
	</form>
</AppDialog>
