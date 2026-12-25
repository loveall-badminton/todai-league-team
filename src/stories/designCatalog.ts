/**
 * Storybook の「Foundations」に並べる見本の一覧。
 * Tailwind はソースに書かれたクラス名だけを CSS にするので、クラス名は組み立てずにそのまま書く。
 */
import { TIE_STATUSES } from '#lib/domain/tieProgress.ts';

export const TONE_SWATCHES = [
	{
		name: 'success',
		use: '進行中・済んだもの',
		steps: [
			'bg-success',
			'bg-success-bg',
			'bg-success-soft',
			'bg-success-border',
			'bg-success-solid'
		]
	},
	{
		name: 'warning',
		use: '運営の対応待ち・迫った締め切り',
		steps: [
			'bg-warning',
			'bg-warning-bg',
			'bg-warning-soft',
			'bg-warning-border',
			'bg-warning-solid'
		]
	},
	{
		name: 'danger',
		use: '失敗・取り返しのつかない操作・期限超過',
		steps: ['bg-danger', 'bg-danger-bg', 'bg-danger-soft', 'bg-danger-border', 'bg-danger-solid']
	},
	{
		name: 'info',
		use: 'チームの動き待ち・説明',
		steps: ['bg-info', 'bg-info-bg', 'bg-info-soft', 'bg-info-border', 'bg-info-solid']
	},
	{
		name: 'court-a',
		use: 'コートの A 側、Aリーグ',
		steps: [
			'bg-court-a',
			'bg-court-a-bg',
			'bg-court-a-soft',
			'bg-court-a-border',
			'bg-court-a-solid'
		]
	},
	{
		name: 'court-b',
		use: 'コートの B 側、Bリーグ',
		steps: [
			'bg-court-b',
			'bg-court-b-bg',
			'bg-court-b-soft',
			'bg-court-b-border',
			'bg-court-b-solid'
		]
	}
] as const;

export const TONE_STEP_NAMES = ['X(文字)', 'X-bg', 'X-soft', 'X-border', 'X-solid'] as const;

export const TEXT_TOKENS = [
	{ className: 'text-default', use: '本文・見出し' },
	{ className: 'text-muted-emphasis', use: '少し控えめな本文' },
	{ className: 'text-muted-foreground', use: '補足' },
	{ className: 'text-muted', use: 'いちばん控えめ(屋外でも読める下限)' }
] as const;

/** 太さは 2 段だけ(読み込むフォントも 400 と 700) */
export const FONT_WEIGHTS = [
	{ className: 'font-normal', use: '本文、説明、ラベル' },
	{ className: 'font-bold', use: '見出し、点数、強調' }
] as const;

export const TYPE_SCALE = [
	'text-2xs',
	'text-xs',
	'text-sm',
	'text-base',
	'text-lg',
	'text-xl',
	'text-2xl'
] as const;

export const RADII = [
	{ className: 'rounded-container', use: 'カード・ダイアログ' },
	{ className: 'rounded-element', use: '行・入力欄・ボタン' },
	{ className: 'rounded-control', use: '小さいボタン・選択肢' },
	{ className: 'rounded-full', use: 'バッジ・丸い印' }
] as const;

export const BUTTON_VARIANTS = [
	'primary',
	'secondary',
	'ghost',
	'danger',
	'success',
	'warning',
	'successSoft',
	'warningSoft',
	'dangerLink'
] as const;

export const BUTTON_SIZES = ['xs', 'sm', 'md', 'lg'] as const;

export const BADGE_TONES = [
	'neutral',
	'info',
	'success',
	'warning',
	'danger',
	'courtA',
	'courtB'
] as const;

export const BADGE_VARIANTS = ['subtle', 'outline', 'solid'] as const;

export const NOTICE_TONES = ['neutral', 'info', 'success', 'warning', 'danger'] as const;

/** 状態のバッジの見本。ラベルはそれぞれの画面と同じ関数で付ける */
export const STATUS_GROUPS = [
	{ name: '対戦', kind: 'tie', statuses: [...TIE_STATUSES] },
	{
		name: '種目',
		kind: 'rubber',
		statuses: ['not_ready', 'ready', 'playing', 'finished', 'confirmed', 'skipped', 'cancelled']
	},
	{
		name: '試合',
		kind: 'match',
		statuses: ['called', 'warmup', 'interval', 'suspended', 'forfeited', 'retired']
	},
	{
		name: 'オーダー提出',
		kind: 'submission',
		statuses: ['draft', 'submitted', 'locked', 'revealed']
	}
] as const;
