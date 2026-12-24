<script lang="ts">
	import { refreshAll } from '$app/navigation';
	import Card from '#lib/components/ui/Card.svelte';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import RealtimeSync from '#lib/components/RealtimeSync.svelte';
	import { useLineupClock } from '#lib/utils/lineupCountdown.svelte.ts';
	import type { PageProps } from './$types';
	import LineupTasks from './LineupTasks.svelte';
	import OfficiatingTasks from './OfficiatingTasks.svelte';

	let { data }: PageProps = $props();

	let myTeamId = $derived(data.authProfile?.teamId ?? null);
	let isTeamAccount = $derived(data.authProfile?.accountType === 'team' && !!myTeamId);

	const { remainingMin } = useLineupClock(() => data.tournamentDate);
</script>

<svelte:head>
	<title>オーダー/審判 | 東大リーグ団体戦</title>
</svelte:head>

<PageHeader title="オーダー/審判">
	{#snippet actions()}
		{#if isTeamAccount}
			<RealtimeSync
				topics={['score', 'schedule']}
				refresh={() => refreshAll()}
				shouldRefresh={(update) => update.topics.includes('schedule')}
				debounceMs={0}
			/>
		{/if}
	{/snippet}
</PageHeader>

{#if !isTeamAccount}
	<Card class="p-6">
		<p class="text-sm text-muted-foreground">
			チームアカウントでログインすると、オーダー提出と審判担当が表示されます。
		</p>
	</Card>
{:else}
	<div class="space-y-6">
		<LineupTasks ties={data.myTies} myTeamId={myTeamId!} {remainingMin} />
		<OfficiatingTasks
			ties={data.myOfficiatingTies}
			rubbersByTieId={data.publicRubbersByTieId}
			{remainingMin}
		/>
	</div>
{/if}
