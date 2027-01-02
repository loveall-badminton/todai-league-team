<script lang="ts">
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import RealtimeSync from '#lib/components/RealtimeSync.svelte';
	import LiveStandings from '../../LiveStandings.svelte';
	import type { RefreshOptions } from '#lib/realtime/queryFlow.ts';
	import { getFreshStandingsPageData, getStandingsPageData } from './standings.remote';

	const standingsQuery = getStandingsPageData();
	// サーバーで描くときもデータを待ち、最初の HTML に順位表を入れる
	let standings = $derived({ current: await standingsQuery });

	async function refreshStandings({ fresh }: RefreshOptions) {
		if (fresh) standingsQuery.set(await getFreshStandingsPageData());
		else await standingsQuery.refresh();
	}
</script>

<svelte:head>
	<title>順位表 | 東大リーグ団体戦</title>
</svelte:head>

{#snippet headerActions()}
	<RealtimeSync
		topics={['standings']}
		refresh={refreshStandings}
		shouldRefresh={(update) => update.topics.includes('standings')}
		pollInterval={30000}
	/>
{/snippet}

<PageHeader title="ライブ表示" titleHidden actions={headerActions} />

<div>
	<LiveStandings query={standings} />
</div>
