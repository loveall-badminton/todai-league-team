<!--
@component
状態のバッジ。進行中だけ塗りつぶし、黄色は運営の対応待ち、青はチームの動き待ち。画面ごとに状態の色を決めない。
-->
<script lang="ts">
	import Badge from './ui/Badge.svelte';
	import { tieStatusLabel } from '#lib/domain/tokyoLeagueLabels.ts';
	import { statusBadgeProps } from '#lib/utils/statusTone.ts';

	let {
		status,
		label,
		class: className = ''
	}: {
		/** 対戦・種目・試合・オーダー提出の状態。色は statusTone が6つのトーンから決める */
		status: string;
		/** 表示する名前。省略すると対戦の状態名(tieStatusLabel) */
		label?: string;
		class?: string;
	} = $props();

	let look = $derived(statusBadgeProps(status));
</script>

<Badge tone={look.tone} variant={look.variant} class={className}>
	{label ?? tieStatusLabel(status)}
</Badge>
