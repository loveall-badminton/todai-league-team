import { describe, expect, it } from 'vitest';
import { LINEUP_STATUSES, lineupMachine } from './lineupStatus';
import { TIE_STATUSES, calculateTieResult, tieMachine, type TieStatus } from './tieProgress';
import {
	ACTIVE_MATCH_STATUSES,
	CONFIRMABLE_MATCH_STATUSES,
	PAPER_RESULT_MATCH_STATUSES,
	matchMachine,
	rubberMachine,
	rubberStatusForMatchStatus
} from './matchStatus';
import {
	rankingTiebreakerMachine,
	rankingTiebreakerStatusForMatchStatus
} from './rankingTiebreakerStatus';
import { officiatingMachine } from './officiatingStatus';
import type { MatchStatus } from './types';

describe('lineupMachine', () => {
	it('lets a team edit only before the organisers approve', () => {
		const editable = LINEUP_STATUSES.filter((s) => lineupMachine.can(s, 'save'));
		expect(editable).toEqual(['draft', 'submitted']);
	});

	it('approves only a submitted lineup, and unlocks only before it is revealed', () => {
		// @ts-expect-error 下書きは承認できない(型でも断る)
		expect(lineupMachine.can('draft', 'lock')).toBe(false);
		expect(lineupMachine.next('submitted', 'lock')).toBe('locked');
		expect(lineupMachine.next('locked', 'unlock')).toBe('submitted');
		// @ts-expect-error 公開したオーダーは承認を取り消せない
		expect(lineupMachine.can('revealed', 'unlock')).toBe(false);
	});

	it('reveals only approved lineups, and undoing a start hides them again', () => {
		// @ts-expect-error 承認前は公開できない
		expect(lineupMachine.can('submitted', 'reveal')).toBe(false);
		expect(lineupMachine.next('locked', 'reveal')).toBe('revealed');
		expect(lineupMachine.next('revealed', 'unreveal')).toBe('locked');
	});
});

describe('tieMachine', () => {
	it('never leaves a confirmed tie', () => {
		expect(tieMachine.events('confirmed')).toEqual([]);
	});

	it('starts only when the lineups are in, and confirms only a finished tie', () => {
		const startable = TIE_STATUSES.filter((s) => tieMachine.can(s, 'start'));
		expect(startable).toEqual(['lineup_submitted']);
		const confirmable = TIE_STATUSES.filter((s) => tieMachine.can(s, 'confirm'));
		expect(confirmable).toEqual(['finished']);
	});

	it('does not let lineup changes move a tie that has started', () => {
		for (const status of ['playing', 'finished', 'confirmed'] as const) {
			// @ts-expect-error 始まった対抗戦はオーダーの変化で動かない(型でも断る)
			expect(tieMachine.can(status, 'lineupsReady')).toBe(false);
			// @ts-expect-error 始まった対抗戦はオーダーが戻っても動かない
			expect(tieMachine.can(status, 'lineupsPending')).toBe(false);
		}
	});

	// 種目の結果から計算し直した状態(calculateTieResult)も、表にある行き先だけになる
	it('agrees with calculateTieResult for a tie in play', () => {
		const tie = (status: TieStatus) => ({ teamAId: 'a', teamBId: 'b', status });
		const rubber = (winnerSide: 'A' | 'B' | null, status: string) => ({ winnerSide, status });
		const decided = [
			rubber('A', 'finished'),
			rubber('A', 'finished'),
			rubber('A', 'finished'),
			rubber(null, 'scheduled'),
			rubber(null, 'scheduled')
		];
		const undecided = [rubber('A', 'finished'), rubber(null, 'playing')];

		expect(calculateTieResult(tie('playing'), decided).status).toBe(
			tieMachine.next('playing', 'decide')
		);
		expect(calculateTieResult(tie('finished'), undecided).status).toBe(
			tieMachine.next('finished', 'reopen')
		);
	});
});

describe('matchMachine', () => {
	const statuses = [
		'scheduled',
		'playing',
		'interval',
		'suspended',
		'finished',
		'forfeited',
		'retired',
		'confirmed',
		'cancelled'
	] as const satisfies readonly MatchStatus[];

	it('takes nothing on a cancelled match, and only an unconfirm on a confirmed one', () => {
		expect(matchMachine.events('cancelled')).toEqual([]);
		expect(matchMachine.events('confirmed')).toEqual(['match_unconfirmed']);
	});

	it('scores only while playing, and decides the next state from the score', () => {
		expect(statuses.filter((s) => matchMachine.can(s, 'rally_won'))).toEqual(['playing']);
		expect(matchMachine.targets('playing', 'rally_won')).toEqual([
			'playing',
			'interval',
			'finished'
		]);
		expect(() => matchMachine.transitionTo('playing', 'rally_won', 'confirmed')).toThrow();
	});

	// 画面とサーバーが使う状態の一覧は、表から言えることと同じ
	it('agrees with the status lists used on screens', () => {
		expect(statuses.filter((s) => matchMachine.can(s, 'match_confirmed'))).toEqual([
			...CONFIRMABLE_MATCH_STATUSES
		]);
		expect(statuses.filter((s) => matchMachine.can(s, 'result_entered'))).toEqual([
			...PAPER_RESULT_MATCH_STATUSES
		]);
		expect(statuses.filter((s) => matchMachine.can(s, 'side_retired'))).toEqual([
			...ACTIVE_MATCH_STATUSES
		]);
	});

	it('lets the organisers cancel only a match that has not ended', () => {
		expect(statuses.filter((s) => matchMachine.can(s, 'cancel'))).toEqual([
			'scheduled',
			'playing',
			'interval',
			'suspended'
		]);
	});

	// 種目と順位決定再試合の状態は、試合の状態を写したもの。試合が表のとおりに動けば、写した先も表のとおりに動く
	it('moves rubbers and ranking tiebreakers only along their own tables', () => {
		for (const from of statuses) {
			for (const event of matchMachine.events(from)) {
				for (const to of matchMachine.targets(from, event)) {
					const rubberFrom = rubberStatusForMatchStatus(from)!;
					const rubberTo = rubberStatusForMatchStatus(to)!;
					const rubberEvent = event === 'cancel' ? 'cancel' : 'matchChanged';
					expect(
						rubberMachine.targets(rubberFrom, rubberEvent),
						`rubber ${rubberFrom} → ${rubberTo} (${event})`
					).toContain(rubberTo);

					const tbFrom = rankingTiebreakerStatusForMatchStatus(from);
					const tbTo = rankingTiebreakerStatusForMatchStatus(to);
					if (tbFrom === null || tbTo === null) continue;
					expect(
						rankingTiebreakerMachine.targets(tbFrom, 'matchChanged'),
						`tiebreaker ${tbFrom} → ${tbTo} (${event})`
					).toContain(tbTo);
				}
			}
		}
	});
});

describe('rubberMachine', () => {
	it('does not cancel a rubber that has ended, and makes a match only for one not yet prepared', () => {
		// @ts-expect-error 終わった種目は打ち切れない(型でも断る)
		expect(rubberMachine.can('finished', 'cancel')).toBe(false);
		// @ts-expect-error 確定した種目も打ち切れない
		expect(rubberMachine.can('confirmed', 'cancel')).toBe(false);
		// @ts-expect-error 打ち切った種目には試合を作れない
		expect(rubberMachine.can('cancelled', 'prepare')).toBe(false);
		expect(rubberMachine.next('not_ready', 'prepare')).toBe('scheduled');
	});
});

describe('officiatingMachine', () => {
	it('marks a change as changed only after the team confirmed', () => {
		expect(officiatingMachine.next('scheduled', 'reassign')).toBe('scheduled');
		expect(officiatingMachine.next('confirmed', 'reassign')).toBe('changed');
	});
});
