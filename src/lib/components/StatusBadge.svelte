<script lang="ts">
	import Badge from './ui/Badge.svelte';
	import { tieStatusLabel } from '#lib/domain/tokyoLeagueLabels.ts';
	import { statusBadgeProps } from '#lib/utils/statusTone.ts';

	let {
		status,
		label,
		class: className = ''
	}: { status: string; label?: string; class?: string } = $props();

	let look = $derived(statusBadgeProps(status));
</script>

<Badge tone={look.tone} variant={look.variant} class={className}>
	{label ?? tieStatusLabel(status)}
</Badge>
