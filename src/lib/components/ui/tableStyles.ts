import { tv, type VariantProps } from '#lib/utils/tv.ts';

/**
 * 表(順位表、種目の表、アカウント一覧)の共通の見た目。
 * table 要素はそのまま書き、クラスだけここから取る。横にはみ出す表は ScrollRegion で包む。
 *
 * - 見出しは小さめの text-muted、背景なし。行は細い線で区切り、最後の行には線を引かない。
 * - 余白はスマホで詰め(px-2)、sm 以上で広げる(px-4)。数字だけの細い列は compact にする。
 */
export const tableStyles = tv({
	slots: {
		table: 'w-full text-sm',
		headRow: 'border-b border-border-subtle',
		row: 'border-b border-border-subtle last:border-0',
		/** 行が 1 つもないときの 1 行(colspan で全列にまたがらせる) */
		empty: 'px-4 py-8 text-center text-sm text-muted'
	}
});

const cellVariants = {
	align: {
		left: 'text-left',
		center: 'text-center',
		right: 'text-right'
	},
	/** 数字だけの細い列(順位表の対戦相手や勝敗数) */
	compact: {
		true: 'px-1 sm:px-2',
		false: 'px-2 sm:px-4'
	}
} as const;

export const tableHeadCell = tv({
	base: 'py-2.5 text-2xs font-medium whitespace-nowrap text-muted sm:text-xs',
	variants: cellVariants,
	defaultVariants: { align: 'left', compact: false }
});

export const tableCell = tv({
	base: 'py-3',
	variants: cellVariants,
	defaultVariants: { align: 'left', compact: false }
});

export type TableCellVariants = VariantProps<typeof tableCell>;
