<script module lang="ts">
	import { defineMeta } from '@storybook/sveltekit';
	import GroupBadge from './GroupBadge.svelte';
	import AccountTypeBadge from './AccountTypeBadge.svelte';

	const { Story } = defineMeta({ title: 'Domain/Badges', component: GroupBadge });
</script>

<Story name="Group">
	{#snippet template()}
		<div class="flex gap-2">
			<GroupBadge groupCode="A" />
			<GroupBadge groupCode="B" />
			<GroupBadge groupCode={null} />
		</div>
	{/snippet}
</Story>

<Story name="Account type">
	{#snippet template()}
		<div class="flex gap-2">
			<AccountTypeBadge accountType="admin" />
			<AccountTypeBadge accountType="team" />
			<AccountTypeBadge accountType="participant" />
		</div>
	{/snippet}
</Story>
