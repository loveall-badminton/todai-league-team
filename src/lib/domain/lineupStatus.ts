import { defineMachine, type Transitions } from '#lib/stateMachine/machine.ts';

/** オーダー提出(lineup_submissions.status)が取りうる値。DB スキーマはここから import する */
export const LINEUP_STATUSES = ['draft', 'submitted', 'locked', 'revealed'] as const;

export type LineupStatus = (typeof LINEUP_STATUSES)[number];

/**
 * save: チームが保存する(提出済みでも下書きに戻る) / submit: チームが提出する
 * lock / unlock: 運営が承認する・承認を解除する / reveal: 対抗戦の開始で公開する / unreveal: 開始を取り消す
 */
export type LineupEvent = 'save' | 'submit' | 'lock' | 'unlock' | 'reveal' | 'unreveal';

/** オーダー提出の状態の移り変わり。運営が承認したら、チームはもう書き換えられない */
export const lineupMachine = defineMachine(
	'lineup',
	{
		draft: { save: 'draft', submit: 'submitted' },
		submitted: { save: 'draft', submit: 'submitted', lock: 'locked' },
		locked: { unlock: 'submitted', reveal: 'revealed' },
		revealed: { unreveal: 'locked' }
	} satisfies Transitions<LineupStatus, LineupEvent>,
	{
		refusals: {
			save: '承認済みまたは公開済みのオーダーは編集できません',
			submit: '承認済みまたは公開済みのオーダーです',
			lock: '提出済みのオーダーだけ承認できます',
			unlock: '承認済みで、まだ公開していないオーダーだけ承認を解除できます',
			reveal: '両チームのオーダー承認が必要です',
			unreveal: '公開済みのオーダーがありません'
		}
	}
);
