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
			danger: 'rounded-element bg-red-600 font-bold text-white shadow-sm hover:bg-red-700',
			success: 'rounded-element bg-emerald-700 font-medium text-white hover:bg-emerald-800',
			warning: 'rounded-element bg-amber-100 font-medium text-amber-800 hover:bg-amber-200',
			violet:
				'rounded-element border border-violet-200 bg-violet-50 font-medium text-violet-700 hover:bg-violet-100',
			/** 表の中の「承認」など、色つきの控えめなボタン */
			successSoft:
				'rounded-element border border-emerald-200 bg-emerald-50 font-medium text-emerald-700 hover:bg-emerald-100',
			warningSoft:
				'rounded-element border border-amber-200 bg-amber-50 font-medium text-amber-700 hover:bg-amber-100',
			/** 「削除」など、文字だけの取り返しのつかない操作(押しやすさのため余白は残す) */
			dangerLink: 'font-medium text-red-500 hover:text-red-700 hover:underline'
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
