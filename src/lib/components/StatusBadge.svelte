<script lang="ts">
	import Badge from './ui/Badge.svelte';
	import { tieStatusLabel } from '#lib/domain/tokyoLeagueLabels.ts';
	import { statusBadgeColor } from '#lib/utils/statusStyles.ts';

	let {
		status,
		label,
		class: className = ''
	}: { status: string; label?: string; class?: string } = $props();
</script>

<Badge color={statusBadgeColor(status)} class={className}>
	{label ?? tieStatusLabel(status)}
</Badge>
