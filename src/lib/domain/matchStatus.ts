import { defineMachine, type Transitions } from '#lib/stateMachine/machine.ts';
import type { MatchStatus, ScoreEventInput } from './types';

/**
 * 試合ステータスの分類とラバー(種目)ステータスへの射影。
 * 進行管理の判定はすべてここを参照し、リテラル配列の重複を作らない。
 */

/** これ以上スコアイベントで状態が進まない終局ステータス */
export const TERMINAL_MATCH_STATUSES = [
	'finished',
	'forfeited',
	'retired',
	'confirmed',
	'cancelled'
] as const satisfies readonly MatchStatus[];

/** コート上で試合が動いている(=中断・インターバル含む)ステータス */
export const ACTIVE_MATCH_STATUSES = [
	'playing',
	'interval',
	'suspended'
] as const satisfies readonly MatchStatus[];

/** 勝敗結果を持ち、承認(confirm)の対象になりうるステータス */
export const CONFIRMABLE_MATCH_STATUSES = [
	'finished',
	'forfeited',
	'retired'
] as const satisfies readonly MatchStatus[];

/** 勝敗結果が確定しているステータス(承認済みを含む) */
export const RESULT_MATCH_STATUSES = [
	'finished',
	'forfeited',
	'retired',
	'confirmed'
] as const satisfies readonly MatchStatus[];

/** 試合の状態が変わるきっかけ。スコアイベントの種類と、運営の打ち切り(cancel) */
export type MatchEvent = ScoreEventInput['type'] | 'cancel';

/** 取り消すと戻る先。取り消せるのは状態を進めた直前の操作で、その前の状態に戻る(undo.ts) */
const UNDO_TARGETS = ['scheduled', 'playing', 'interval', 'suspended'] as const;
/** 運営の手で終わらせられる(まだ終わっていない試合) */
const ENDINGS = {
	side_forfeited: 'forfeited',
	result_entered: 'finished',
	cancel: 'cancelled'
} as const;

/**
 * 試合の状態の移り変わり。1 点で試合中・インターバル・試合終了のどれになるかのように、
 * 行き先が点数で決まるイベントは候補を並べる(applyScoreEvent が計算した行き先を確かめる)
 */
export const matchMachine = defineMachine(
	'match',
	{
		scheduled: { match_started: 'playing', ...ENDINGS },
		playing: {
			rally_won: ['playing', 'interval', 'finished'],
			let_called: 'playing',
			correction: 'playing',
			match_suspended: 'suspended',
			side_retired: 'retired',
			undo: UNDO_TARGETS,
			...ENDINGS
		},
		interval: {
			game_started: 'playing',
			match_suspended: 'suspended',
			side_retired: 'retired',
			undo: UNDO_TARGETS,
			...ENDINGS
		},
		suspended: {
			// 中断する前の状態に戻る
			match_resumed: ['playing', 'interval'],
			correction: 'suspended',
			side_retired: 'retired',
			undo: UNDO_TARGETS,
			...ENDINGS
		},
		finished: { match_confirmed: 'confirmed', undo: UNDO_TARGETS },
		forfeited: { match_confirmed: 'confirmed', undo: UNDO_TARGETS },
		retired: { match_confirmed: 'confirmed', undo: UNDO_TARGETS },
		// 承認を解除すると、承認する前の状態に戻る
		confirmed: { match_unconfirmed: ['finished', 'forfeited', 'retired'] },
		cancelled: {}
	} satisfies Transitions<MatchStatus, MatchEvent>,
	{
		refusals: {
			match_started: 'Match can be started only from scheduled',
			game_started: 'Game can be started only from interval',
			rally_won: 'Rally can be recorded only while playing',
			undo: '取り消せる操作がありません',
			correction: 'スコアを修正できるのは、ゲームの進行中か中断中だけです',
			let_called: 'Let can be recorded only while playing',
			match_suspended: 'Match can be suspended only while playing or during interval',
			match_resumed: 'Match can be resumed only from suspended',
			side_forfeited: '不戦敗を記録できるのは試合開始前または進行中のみです',
			side_retired: '棄権を記録できるのは試合進行中のみです',
			match_confirmed: 'Only terminal matches can be confirmed',
			match_unconfirmed: 'Only confirmed matches can be unconfirmed',
			result_entered: '結果を入力できるのは、終わっていない試合だけです',
			cancel: 'すでに終わっている試合は打ち切りできません'
		}
	}
);

export function isTerminalMatchStatus(status: string): boolean {
	return (TERMINAL_MATCH_STATUSES as readonly string[]).includes(status);
}

export function isActiveMatchStatus(status: string): boolean {
	return (ACTIVE_MATCH_STATUSES as readonly string[]).includes(status);
}

/** 紙で続けた試合の結果を入力できる(まだ終わっていない)試合。scoring.ts の result_entered と同じ */
export const PAPER_RESULT_MATCH_STATUSES = [
	'scheduled',
	...ACTIVE_MATCH_STATUSES
] as const satisfies readonly MatchStatus[];

export function canEnterPaperResult(status: string): boolean {
	return (PAPER_RESULT_MATCH_STATUSES as readonly string[]).includes(status);
}

export function isConfirmableMatchStatus(
	status: string
): status is 'finished' | 'forfeited' | 'retired' {
	return (CONFIRMABLE_MATCH_STATUSES as readonly string[]).includes(status);
}

export function isResultMatchStatus(status: string): boolean {
	return (RESULT_MATCH_STATUSES as readonly string[]).includes(status);
}

/** rubbers.status が取りうる値(DB スキーマと一致させる) */
export type RubberStatus =
	| 'not_ready'
	| 'ready'
	| 'scheduled'
	| 'playing'
	| 'finished'
	| 'confirmed'
	| 'skipped'
	| 'cancelled';

/** これ以上進行しない(=対抗戦の消化済みとして数える)ラバーのステータス */
export const TERMINAL_RUBBER_STATUSES = [
	'finished',
	'confirmed',
	'skipped',
	'cancelled'
] as const satisfies readonly RubberStatus[];

/**
 * 種目の状態が変わるきっかけ。prepare / unprepare は試合を作る・消す(対抗戦の開始と取り消し)、
 * cancel は打ち切り、matchChanged は試合の状態が変わったとき(rubberStatusForMatchStatus で写す)
 */
export type RubberEvent = 'prepare' | 'unprepare' | 'cancel' | 'matchChanged';

/** 種目の状態の移り変わり。終わった種目は打ち切れない。ready / skipped は今は使っていない */
export const rubberMachine = defineMachine(
	'rubber',
	{
		not_ready: { prepare: 'scheduled', cancel: 'cancelled' },
		ready: { prepare: 'scheduled', cancel: 'cancelled' },
		scheduled: {
			unprepare: 'not_ready',
			cancel: 'cancelled',
			// 不戦敗や紙の結果の入力なら、始まらずに終わる
			matchChanged: ['scheduled', 'playing', 'finished']
		},
		playing: { cancel: 'cancelled', matchChanged: ['scheduled', 'playing', 'finished'] },
		// 取り消しで、試合中や開始前(開始前の不戦敗を取り消したとき)に戻る
		finished: { matchChanged: ['scheduled', 'playing', 'finished', 'confirmed'] },
		confirmed: { matchChanged: ['finished', 'confirmed'] },
		skipped: {},
		cancelled: {}
	} satisfies Transitions<RubberStatus, RubberEvent>,
	{
		refusals: {
			prepare: '打ち切った種目の試合は作れません',
			cancel: 'すでに終了している種目は打ち切りできません'
		}
	}
);

export function isTerminalRubberStatus(status: string): boolean {
	return (TERMINAL_RUBBER_STATUSES as readonly string[]).includes(status);
}

/**
 * 試合ステータスをラバー表示用ステータスに射影する。
 * DB 上の matches.status は MatchState に無い 'called' / 'warmup' も含むため string を受ける。
 * 対応が無いステータスは null(呼び出し側で「更新しない」等の扱いにする)。
 */
export function rubberStatusForMatchStatus(matchStatus: string): RubberStatus | null {
	if (matchStatus === 'confirmed') return 'confirmed';
	if (isConfirmableMatchStatus(matchStatus)) return 'finished';
	if (isActiveMatchStatus(matchStatus)) return 'playing';
	if (['scheduled', 'called', 'warmup'].includes(matchStatus)) return 'scheduled';
	if (matchStatus === 'cancelled') return 'cancelled';
	return null;
}
