import { defineMachine, type Transitions } from '#lib/stateMachine/machine.ts';
import { isActiveMatchStatus, isConfirmableMatchStatus } from './matchStatus';

/** 順位決定再試合(ranking_tiebreakers.status)が取りうる値。DB スキーマはここから import する */
export const RANKING_TIEBREAKER_STATUSES = [
	'scheduled',
	'playing',
	'finished',
	'confirmed',
	'cancelled'
] as const;

export type RankingTiebreakerStatus = (typeof RANKING_TIEBREAKER_STATUSES)[number];

/** 再試合の状態は、試合の状態に合わせて変わる(matchChanged) */
export const rankingTiebreakerMachine = defineMachine('rankingTiebreaker', {
	scheduled: { matchChanged: ['scheduled', 'playing', 'finished'] },
	playing: { matchChanged: ['scheduled', 'playing', 'finished'] },
	finished: { matchChanged: ['scheduled', 'playing', 'finished', 'confirmed'] },
	confirmed: { matchChanged: ['finished', 'confirmed'] },
	cancelled: {}
} satisfies Transitions<RankingTiebreakerStatus, 'matchChanged'>);

/** 試合の状態を再試合の状態に写す。対応がなければ null(更新しない) */
export function rankingTiebreakerStatusForMatchStatus(
	matchStatus: string
): RankingTiebreakerStatus | null {
	if (matchStatus === 'confirmed') return 'confirmed';
	if (isConfirmableMatchStatus(matchStatus)) return 'finished';
	if (isActiveMatchStatus(matchStatus)) return 'playing';
	if (matchStatus === 'scheduled') return 'scheduled';
	return null;
}
