import { tv, type VariantProps } from '#lib/utils/tv.ts';

/**
 * ダイアログの枠。スマホでは左右に 1rem ずつ余白を残し、高さは画面の 90% まで(中はスクロール)。
 */
export const dialogStyles = tv({
	slots: {
		overlay: 'fixed inset-0 z-40 bg-black/40 backdrop-blur-sm',
		content:
			'fixed top-1/2 left-1/2 z-50 max-h-[90dvh] w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-container bg-white p-6 shadow-xl outline-none',
		title: 'text-base font-semibold text-default',
		description: 'mt-1 text-sm text-muted-foreground'
	},
	variants: {
		size: {
			/** 確認だけのダイアログ */
			sm: { content: 'max-w-sm' },
			/** 入力欄が数個 */
			md: { content: 'max-w-md' },
			lg: { content: 'max-w-lg' },
			/** 入力欄が多い(運営の PC の画面) */
			xl: { content: 'max-w-2xl' }
		}
	},
	defaultVariants: { size: 'md' }
});

export type DialogSize = NonNullable<VariantProps<typeof dialogStyles>['size']>;
