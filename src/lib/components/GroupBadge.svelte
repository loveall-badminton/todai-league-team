<script lang="ts">
	import Badge from './ui/Badge.svelte';
	import { groupBadgeTone } from '#lib/utils/statusTone.ts';

	let { groupCode }: { groupCode: string | null } = $props();

	let label = $derived(groupCode === 'A' ? 'Aリーグ' : groupCode === 'B' ? 'Bリーグ' : '未割当');
</script>

<Badge tone={groupBadgeTone(groupCode)}>
	{label}
</Badge>
