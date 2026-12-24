<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import Badge from './ui/Badge.svelte';

	let { accountType }: { accountType: string } = $props();

	let tone: ComponentProps<typeof Badge>['tone'] = $derived(
		accountType === 'admin' ? 'danger' : accountType === 'team' ? 'info' : 'neutral'
	);
	let label = $derived(
		accountType === 'admin' ? '運営' : accountType === 'team' ? 'チーム' : '参加者'
	);
</script>

<Badge {tone}>
	{label}
</Badge>
