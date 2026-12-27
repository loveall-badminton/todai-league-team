import { tv, type VariantProps } from '#lib/utils/tv.ts';

/** 押すと別の画面に移る、カード型の行(LinkCard)の見た目 */
export const linkCardStyles = tv({
	base: 'flex items-center justify-between gap-3 rounded-element border px-4 py-3 transition-colors',
	variants: {
		tone: {
			neutral: 'border-border bg-surface hover:border-zinc-400 hover:bg-zinc-50',
			/** 運営やチームの対応を待っているもの */
			warning: 'border-warning-border bg-surface hover:border-warning-solid hover:bg-warning-bg',
			/** 済んだもの・順調なもの */
			success: 'border-success-border bg-success-bg/60 hover:bg-success-bg'
		}
	},
	defaultVariants: { tone: 'neutral' }
});

export type LinkCardTone = NonNullable<VariantProps<typeof linkCardStyles>['tone']>;
