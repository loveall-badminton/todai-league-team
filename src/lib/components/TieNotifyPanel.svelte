<script lang="ts">
	import { formatTimeOfDay } from '#lib/utils/timeOfDay.ts';
	import { untrack } from 'svelte';
	import AppTextarea from '#lib/components/ui/AppTextarea.svelte';
	import Card from '#lib/components/ui/Card.svelte';
	import CopyButton from '#lib/components/ui/CopyButton.svelte';
	import { courtDisplayLabel, rubberLabel } from '#lib/domain/tokyoLeagueLabels.ts';
	import { MessageSquareDashed } from '@lucide/svelte';

	type TieSlot = {
		tieCode: string;
		lineupDueAt: string | null;
		venue: string | null;
		courtBlockCode: string | null;
		teamScoreA: number;
		teamScoreB: number;
	};

	type RubberSlot = {
		code: string;
		winnerSide: 'A' | 'B' | null;
		gameDetails: { scoreA: number; scoreB: number }[];
	};

	let {
		tie,
		teamAName,
		teamBName,
		rubbers
	}: {
		tie: TieSlot;
		teamAName: string | null;
		teamBName: string | null;
		rubbers: RubberSlot[];
	} = $props();
	const uid = $props.id();

	function reminderTemplate() {
		const nA = teamAName ?? 'A側';
		const nB = teamBName ?? 'B側';
		return [
			'【オーダー提出のお願い】',
			`${tie.tieCode}（${nA} vs ${nB}）`,
			`提出期限：${tie.lineupDueAt ? formatTimeOfDay(tie.lineupDueAt) : '（未設定）'}`,
			'',
			'オーダーの提出をお願いします。'
		].join('\n');
	}

	function callTemplate() {
		const nA = teamAName ?? 'A側';
		const nB = teamBName ?? 'B側';
		const court = courtDisplayLabel(tie.venue, tie.courtBlockCode);
		return ['【コール】', `${tie.tieCode}（${nA} vs ${nB}）`, `${court}にお集まりください。`].join(
			'\n'
		);
	}

	function resultTemplate() {
		const nA = teamAName ?? 'A側';
		const nB = teamBName ?? 'B側';
		const played = rubbers.filter((r) => r.winnerSide);
		const rubberLines = played
			.map((r) => {
				const winner = r.winnerSide === 'A' ? nA : nB;
				const scores = r.gameDetails.length
					? '（' + r.gameDetails.map((g) => `${g.scoreA}-${g.scoreB}`).join(', ') + '）'
					: '';
				return `${rubberLabel(r.code)}：${winner}${scores}`;
			})
			.join('\n');
		return [
			'【試合結果】',
			`${tie.tieCode}`,
			`${nA} ${tie.teamScoreA} - ${tie.teamScoreB} ${nB}`,
			...(rubberLines ? ['', rubberLines] : [])
		].join('\n');
	}

	let reminderText = $state(reminderTemplate());
	let callText = $state(callTemplate());
	// liveRubbers はマウント後に非同期で届くため、最初は gameDetails が空になる。
	// スコアの有無が変わったときだけ文面を作り直し、それ以外の更新(リアルタイム refresh 等)では
	// ユーザーが編集した内容を保持する。resultText は書き込み可能な $derived(bind:value で編集)。
	const hasGameScores = $derived(rubbers.some((r) => r.gameDetails.length > 0));
	let resultText = $derived.by(() => {
		void hasGameScores;
		return untrack(resultTemplate);
	});
</script>

<Card flush>
	{#snippet header()}
		<div class="flex items-center gap-2">
			<MessageSquareDashed class="size-4 text-muted-foreground" />
			<h2 class="text-sm font-bold text-default">チャット通知文面</h2>
		</div>
	{/snippet}

	<div class="divide-y divide-border-subtle">
		<div class="space-y-2 px-5 py-4">
			<div class="flex items-center justify-between">
				<label for="{uid}-reminder" class="text-xs font-normal text-zinc-600"
					>オーダー提出催促</label
				>
				<CopyButton text={reminderText} label="催促文をコピー" />
			</div>
			<AppTextarea id="{uid}-reminder" bind:value={reminderText} rows={5} class="text-xs" />
		</div>

		<div class="space-y-2 px-5 py-4">
			<div class="flex items-center justify-between">
				<label for="{uid}-call" class="text-xs font-normal text-zinc-600">コール</label>
				<CopyButton text={callText} label="コール文をコピー" />
			</div>
			<AppTextarea id="{uid}-call" bind:value={callText} rows={4} class="text-xs" />
		</div>

		<div class="space-y-2 px-5 py-4">
			<div class="flex items-center justify-between">
				<label for="{uid}-result" class="text-xs font-normal text-zinc-600">試合結果</label>
				<CopyButton text={resultText} label="結果文をコピー" />
			</div>
			<AppTextarea id="{uid}-result" bind:value={resultText} rows={7} class="text-xs" />
		</div>
	</div>
</Card>
