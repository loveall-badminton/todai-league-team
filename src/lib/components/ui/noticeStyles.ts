import { tv, type VariantProps } from '#lib/utils/tv.ts';

/** お知らせの枠(Notice)の見た目。色は役割(tone)で選ぶ */
export const noticeStyles = tv({
	base: 'flex items-start gap-2.5 rounded-element border px-4 py-3 text-sm leading-relaxed',
	variants: {
		tone: {
			neutral: 'border-border bg-surface text-muted-emphasis',
			info: 'border-info-border bg-info-bg text-info',
			success: 'border-success-border bg-success-bg text-success',
			warning: 'border-warning-border bg-warning-bg text-warning',
			danger: 'border-danger-border bg-danger-bg text-danger'
		}
	},
	defaultVariants: { tone: 'info' }
});

export type NoticeTone = NonNullable<VariantProps<typeof noticeStyles>['tone']>;
