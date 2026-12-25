<!--
@component
色つきの小さなラベル。色は tone(役割)で選ぶ。状態は StatusBadge を使う。
-->
<script lang="ts" module>
	import { tv, type VariantProps } from '#lib/utils/tv.ts';

	/**
	 * バッジは色の名前ではなく役割(tone)で指定する。
	 * 状態を表すときは StatusBadge(statusTone の決まり)を使う。
	 */
	export const badgeStyles = tv({
		base: 'inline-flex items-center rounded-full font-medium',
		variants: {
			variant: {
				subtle: '',
				outline: 'border bg-white',
				solid: 'text-white'
			},
			tone: {
				neutral: '',
				info: '',
				success: '',
				warning: '',
				danger: '',
				/** リーグの見分け(GroupBadge)だけに使う */
				league: '',
				/** コートの左右(A側・B側) */
				courtA: '',
				courtB: ''
			},
			size: {
				sm: 'px-2 py-0.5 text-xs',
				md: 'px-2.5 py-1 text-sm'
			}
		},
		compoundVariants: [
			{ variant: 'subtle', tone: 'neutral', class: 'bg-zinc-100 text-muted-emphasis' },
			{ variant: 'subtle', tone: 'info', class: 'bg-info-soft text-info' },
			{ variant: 'subtle', tone: 'success', class: 'bg-success-soft text-success' },
			{ variant: 'subtle', tone: 'warning', class: 'bg-warning-soft text-warning' },
			{ variant: 'subtle', tone: 'danger', class: 'bg-danger-soft text-danger' },
			{ variant: 'subtle', tone: 'league', class: 'bg-league-soft text-league' },
			{ variant: 'subtle', tone: 'courtA', class: 'bg-court-a-soft text-court-a' },
			{ variant: 'subtle', tone: 'courtB', class: 'bg-court-b-soft text-court-b' },
			{ variant: 'outline', tone: 'neutral', class: 'border-zinc-300 text-muted-foreground' },
			{ variant: 'outline', tone: 'info', class: 'border-info-border text-info' },
			{ variant: 'outline', tone: 'success', class: 'border-success-border text-success' },
			{ variant: 'outline', tone: 'warning', class: 'border-warning-border text-warning' },
			{ variant: 'outline', tone: 'danger', class: 'border-danger-border text-danger' },
			{ variant: 'outline', tone: 'league', class: 'border-league-border text-league' },
			{ variant: 'outline', tone: 'courtA', class: 'border-court-a-border text-court-a' },
			{ variant: 'outline', tone: 'courtB', class: 'border-court-b-border text-court-b' },
			{ variant: 'solid', tone: 'neutral', class: 'bg-zinc-800' },
			{ variant: 'solid', tone: 'info', class: 'bg-info-solid' },
			{ variant: 'solid', tone: 'success', class: 'bg-success-solid' },
			{ variant: 'solid', tone: 'warning', class: 'bg-warning-solid' },
			{ variant: 'solid', tone: 'danger', class: 'bg-danger-solid' },
			{ variant: 'solid', tone: 'league', class: 'bg-league-solid' },
			{ variant: 'solid', tone: 'courtA', class: 'bg-court-a-solid' },
			{ variant: 'solid', tone: 'courtB', class: 'bg-court-b-solid' }
		],
		defaultVariants: {
			variant: 'subtle',
			tone: 'neutral',
			size: 'sm'
		}
	});

	export type BadgeTone = NonNullable<VariantProps<typeof badgeStyles>['tone']>;
	export type BadgeVariant = NonNullable<VariantProps<typeof badgeStyles>['variant']>;
</script>

<script lang="ts">
	import { cn } from '#lib/utils/cn.ts';

	let {
		variant = 'subtle',
		tone = 'neutral',
		size = 'sm',
		class: className = '',
		children
	}: {
		variant?: BadgeVariant;
		tone?: BadgeTone;
		size?: VariantProps<typeof badgeStyles>['size'];
		class?: string;
		children?: import('svelte').Snippet;
	} = $props();
</script>

<span class={cn(badgeStyles({ variant, tone, size }), className)}>
	{@render children?.()}
</span>
