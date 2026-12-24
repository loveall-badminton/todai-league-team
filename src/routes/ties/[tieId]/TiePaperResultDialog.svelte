<script lang="ts">
	import { Dialog } from 'bits-ui';
	import { toast } from 'svelte-sonner';
	import AppButton from '#lib/components/ui/AppButton.svelte';
	import AppInput from '#lib/components/ui/AppInput.svelte';
	import DialogCloseButton from '#lib/components/ui/DialogCloseButton.svelte';
	import { rubberLabel } from '#lib/domain/tokyoLeagueLabels.ts';
	import type { RubberRow } from '#lib/types/entities.ts';
	import { errorMessage } from '#lib/utils/errorMessage.ts';
	import { enterPaperResult } from './tie.remote';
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
		/** 入力できたあと(対戦画面を取り直す) */
		onEntered: () => Promise<void>;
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
			await enterPaperResult({ matchId: row.matchId!, refereeName, games });
			toast.success(`${rubberLabel(row.code)} の結果を入力しました`);
			open = false;
			await onEntered();
		} catch (caught) {
			toast.error(errorMessage(caught, '結果を入力できませんでした'));
		} finally {
			submitting = false;
		}
	}
</script>

<Dialog.Root bind:open {onOpenChange}>
	<Dialog.Trigger
		class="cursor-pointer rounded-control border border-border bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-muted"
	>
		紙の結果を入力
	</Dialog.Trigger>
	<Dialog.Portal>
		<Dialog.Overlay class="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm" />
		<Dialog.Content
			class="fixed top-1/2 left-1/2 z-50 max-h-[90dvh] w-full max-w-md -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-container bg-white p-6 shadow-xl outline-none"
		>
			<div class="mb-4 flex items-start justify-between gap-3">
				<div>
					<Dialog.Title class="text-base font-semibold text-default">
						{rubberLabel(row.code)} の結果を入力
					</Dialog.Title>
					<Dialog.Description class="mt-1 text-xs text-muted-foreground">
						紙のスコアシートの各ゲームのスコアを入力します。1点ごとの経過は残りません。
						スコアシートの審判名と署名を、勝者確認として扱います。入力後に運営承認で確定します。
					</Dialog.Description>
				</div>
				<DialogCloseButton class="shrink-0" />
			</div>

			<form class="space-y-4" onsubmit={submit}>
				<div class="grid grid-cols-[5rem_1fr_1fr] items-end gap-2 text-sm">
					<span></span>
					<span class="truncate text-xs font-medium text-muted-emphasis">
						{teamAName}
						<span class="block truncate font-normal text-muted">{row.playersA.join('・')}</span>
					</span>
					<span class="truncate text-xs font-medium text-muted-emphasis">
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
					<span class="text-xs font-medium text-muted-emphasis">審判名</span>
					<AppInput bind:value={refereeName} required />
				</label>
				<div class="flex justify-end gap-2 pt-1">
					<Dialog.Close>
						{#snippet child({ props })}
							<AppButton {...props} type="button" variant="secondary">キャンセル</AppButton>
						{/snippet}
					</Dialog.Close>
					<AppButton type="submit" disabled={submitting}>入力する</AppButton>
				</div>
			</form>
		</Dialog.Content>
	</Dialog.Portal>
</Dialog.Root>
