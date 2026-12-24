import { tv, type VariantProps } from '#lib/utils/tv.ts';

/**
 * ボタンの見た目。AppButton と、ConfirmDialog の開くボタンが同じものを使う。
 * 色やサイズを class で書き足す代わりに、ここに種類を足す。
 */
export const buttonStyles = tv({
	base: 'inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer',
	variants: {
		variant: {
			primary: 'rounded-element bg-zinc-950 font-medium text-white hover:bg-zinc-800',
			secondary:
				'rounded-element border border-border bg-white font-medium text-zinc-700 hover:bg-zinc-100',
			ghost: 'font-medium text-zinc-700 hover:text-default',
			danger: 'rounded-element bg-danger-solid font-bold text-white shadow-sm hover:brightness-95',
			success: 'rounded-element bg-success-solid font-medium text-white hover:brightness-95',
			warning: 'rounded-element bg-warning-soft font-medium text-warning hover:brightness-95',
			violet:
				'rounded-element border border-accent-border bg-accent-bg font-medium text-accent hover:bg-accent-soft',
			/** 表の中の「承認」など、色つきの控えめなボタン */
			successSoft:
				'rounded-element border border-success-border bg-success-bg font-medium text-success hover:bg-success-soft',
			warningSoft:
				'rounded-element border border-warning-border bg-warning-bg font-medium text-warning hover:bg-warning-soft',
			/** 「削除」など、文字だけの取り返しのつかない操作(押しやすさのため余白は残す) */
			dangerLink: 'font-medium text-danger hover:underline'
		},
		size: {
			/** 表の行の中に置く小さなボタン */
			xs: 'rounded-control px-2.5 py-1 text-xs',
			sm: 'px-3 py-3 text-xs',
			md: 'px-4 py-3 text-sm',
			lg: 'px-6 py-3.5 text-sm'
		}
	}
});

export type ButtonVariant = NonNullable<VariantProps<typeof buttonStyles>['variant']>;
export type ButtonSize = NonNullable<VariantProps<typeof buttonStyles>['size']>;
