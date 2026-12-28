<script lang="ts">
	import AppButton from '#lib/components/ui/AppButton.svelte';
	import AppSelect from '#lib/components/ui/AppSelect.svelte';
	import Card from '#lib/components/ui/Card.svelte';
	import CourtSideToggle from '#lib/components/CourtSideToggle.svelte';
	import type { SelectItem } from '#lib/types/ui.ts';
	import { start, startGame } from './referee.remote';

	// 試合開始(scheduled)と次ゲーム開始(interval)のフォーム。
	// 1st サーバーとレシーバーを選び、エンドを入れ替えられる。
	let {
		status,
		currentGameNo,
		serverItems,
		receiverItems,
		leftTeamName,
		rightTeamName,
		leftPlayers,
		rightPlayers,
		accentLeft,
		accentRight,
		onchangeends,
		onresult,
		waiting = false
	}: {
		status: 'scheduled' | 'interval';
		currentGameNo: number;
		serverItems: SelectItem[];
		receiverItems: SelectItem[];
		leftTeamName: string | null | undefined;
		rightTeamName: string | null | undefined;
		leftPlayers: string[];
		rightPlayers: string[];
		accentLeft: 'pink' | 'cyan';
		accentRight: 'pink' | 'cyan';
		onchangeends: () => void;
		/** フォーム送信後の結果(start.result / startGame.result)を受け取る */
		onresult: (result: unknown) => Promise<void>;
		/** 送信待ちの記録がある。サーバーの状態が追いつくまで開始できない */
		waiting?: boolean;
	} = $props();

	let initialServerPlayerId = $state('');
	let initialReceiverPlayerId = $state('');

	const enhancedStart = start.enhance(async (form) => {
		await form.submit();
		await onresult(start.result);
	});

	const enhancedStartGame = startGame.enhance(async (form) => {
		await form.submit();
		await onresult(startGame.result);
	});
</script>

{#snippet playerSelects(serverName: string, receiverName: string)}
	<label class="grid gap-1">
		<span class="text-xs font-normal text-muted-foreground">1st サーバー</span>
		<AppSelect name={serverName} bind:value={initialServerPlayerId} items={serverItems} required />
	</label>
	<label class="grid gap-1">
		<span class="text-xs font-normal text-muted-foreground">1st レシーバー</span>
		<AppSelect
			name={receiverName}
			bind:value={initialReceiverPlayerId}
			items={receiverItems}
			required
		/>
	</label>
{/snippet}

<Card>
	<h2 class="mb-3 font-bold">
		{status === 'scheduled' ? '試合開始' : '次ゲーム開始'}
	</h2>

	<div class="mb-4">
		<CourtSideToggle
			{leftTeamName}
			{rightTeamName}
			{leftPlayers}
			{rightPlayers}
			{accentLeft}
			{accentRight}
			label="エンドを入れ替える"
			ontoggle={onchangeends}
		/>
	</div>

	{#if status === 'scheduled'}
		<form {...enhancedStart} class="grid gap-3 sm:grid-cols-2">
			{@render playerSelects(
				start.fields.initialServerPlayerId.as('select').name,
				start.fields.initialReceiverPlayerId.as('select').name
			)}
			<div class="sm:col-span-2">
				<AppButton type="submit" size="lg" class="w-full font-bold" disabled={waiting}>
					{waiting ? '送信待ちの記録を送っています' : '開始'}
				</AppButton>
			</div>
		</form>
	{:else}
		<form {...enhancedStartGame} class="grid gap-3 sm:grid-cols-2">
			<input {...startGame.fields.gameNo.as('hidden', currentGameNo.toString())} />
			{@render playerSelects(
				startGame.fields.initialServerPlayerId.as('select').name,
				startGame.fields.initialReceiverPlayerId.as('select').name
			)}
			<div class="sm:col-span-2">
				<AppButton type="submit" size="lg" class="w-full font-bold" disabled={waiting}>
					{waiting ? '送信待ちの記録を送っています' : '開始'}
				</AppButton>
			</div>
		</form>
	{/if}
</Card>
