<script lang="ts" module>
	import type { SelectItem } from '#lib/types/ui.ts';

	export type FinalsTeamSlot = {
		name: string;
		value: string;
		items: SelectItem[];
		placeholder: string;
		/** 順位からの推奨候補と違うチームが選ばれている */
		mismatch: boolean;
		onselect: (teamId: string) => void;
	};
</script>

<script lang="ts">
	import AppSelect from '#lib/components/ui/AppSelect.svelte';
	import SectionLabel from '#lib/components/ui/SectionLabel.svelte';
	import { TriangleAlert } from '@lucide/svelte';

	// 1 試合分の「A vs B」のチーム選択
	let {
		label,
		a,
		b,
		class: className = ''
	}: { label: string; a: FinalsTeamSlot; b: FinalsTeamSlot; class?: string } = $props();
</script>

{#snippet teamSelect(slot: FinalsTeamSlot, side: string)}
	<div class="min-w-0 flex-1 space-y-1">
		<AppSelect
			name={slot.name}
			bind:value={() => slot.value, slot.onselect}
			items={slot.items}
			placeholder={slot.placeholder}
			aria-label={`${label}の${side}`}
		/>
		{#if slot.mismatch}
			<p class="flex items-center gap-1 text-xs text-warning">
				<TriangleAlert class="size-3.5 shrink-0" />
				推奨候補と異なるチームです
			</p>
		{/if}
	</div>
{/snippet}

<div class={['space-y-2', className]}>
	<SectionLabel>{label}</SectionLabel>
	<div class="flex items-start gap-2">
		{@render teamSelect(a, 'A側')}
		<span class="mt-2.5 shrink-0 text-xs font-normal text-muted">vs</span>
		{@render teamSelect(b, 'B側')}
	</div>
</div>
