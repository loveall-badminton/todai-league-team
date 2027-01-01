// アプリのすべての状態遷移の表を、同じ点検にかける。表を足したら、ここに 1 行足す。
// 画面の部品の表も読むので、ブラウザで動く client プロジェクトで走らせる(ファイル名が .svelte.test.ts)。
import { describe, expect, expectTypeOf, it } from 'vitest';
import { machineProblems } from './check';
import type { EventOfMachine, StateOfMachine } from './machine';
import { tieMachine, TIE_STATUSES, type TieEvent } from '#lib/domain/tieProgress.ts';
import { lineupMachine, LINEUP_STATUSES, type LineupEvent } from '#lib/domain/lineupStatus.ts';
import {
	matchMachine,
	rubberMachine,
	type MatchEvent,
	type RubberEvent
} from '#lib/domain/matchStatus.ts';
import {
	rankingTiebreakerMachine,
	RANKING_TIEBREAKER_STATUSES
} from '#lib/domain/rankingTiebreakerStatus.ts';
import {
	officiatingMachine,
	OFFICIATING_ASSIGNMENT_STATUSES,
	type OfficiatingEvent
} from '#lib/domain/officiatingStatus.ts';
import { wakeLockMachine } from '#lib/attachments/wakeLock.ts';
import { liveChannelMachine } from '#lib/realtime/liveChannel.svelte.ts';
import { queueMachine } from '../../routes/referee/[matchId]/scoreQueue.svelte';
import { realtimeSyncMachine } from '#lib/components/RealtimeSync.svelte';
import { collapsibleMachine } from '#lib/components/ui/CollapsibleSection.svelte';
import { pressMachine } from '#lib/components/ui/LongPressButton.svelte';

describe('every state machine', () => {
	// 行けない状態と、終わりでもないのに行き止まりの状態がない
	it('reaches every state and has no dead ends', () => {
		const problems = [
			// 対抗戦は作るときにオーダー待ち(lineup_pending)。cancelled は DB の値として残しているだけ
			machineProblems(tieMachine, {
				initial: ['scheduled', 'lineup_pending'],
				terminal: ['confirmed'],
				unused: ['cancelled']
			}),
			machineProblems(lineupMachine, { initial: 'draft' }),
			machineProblems(matchMachine, { initial: 'scheduled', terminal: ['cancelled'] }),
			// ready と skipped は DB の値として残しているだけ
			machineProblems(rubberMachine, {
				initial: 'not_ready',
				terminal: ['cancelled'],
				unused: ['ready', 'skipped']
			}),
			machineProblems(rankingTiebreakerMachine, {
				initial: 'scheduled',
				unused: ['cancelled']
			}),
			machineProblems(officiatingMachine, { initial: 'scheduled' }),
			machineProblems(queueMachine, { initial: 'idle' }),
			machineProblems(liveChannelMachine, { initial: 'closed', terminal: ['stopped'] }),
			machineProblems(wakeLockMachine, { initial: 'released', terminal: ['stopped'] }),
			machineProblems(realtimeSyncMachine, { initial: 'connecting' }),
			machineProblems(collapsibleMachine, { initial: 'closed' }),
			machineProblems(pressMachine, { initial: 'idle' })
		].flat();
		expect(problems).toEqual([]);
	});

	// DB の列の値と、表の状態が同じ
	it('lists the same states as the database columns', () => {
		expect([...tieMachine.states].sort()).toEqual([...TIE_STATUSES].sort());
		expect([...lineupMachine.states].sort()).toEqual([...LINEUP_STATUSES].sort());
		expect([...rankingTiebreakerMachine.states].sort()).toEqual(
			[...RANKING_TIEBREAKER_STATUSES].sort()
		);
		expect([...officiatingMachine.states].sort()).toEqual(
			[...OFFICIATING_ASSIGNMENT_STATUSES].sort()
		);
	});

	// 型で決めたイベントは、どれも表のどこかで受け付ける(書き漏らしたら型のエラーになる)
	it('uses every declared event somewhere in its table', () => {
		expectTypeOf<EventOfMachine<typeof tieMachine>>().toEqualTypeOf<TieEvent>();
		expectTypeOf<EventOfMachine<typeof lineupMachine>>().toEqualTypeOf<LineupEvent>();
		expectTypeOf<EventOfMachine<typeof matchMachine>>().toEqualTypeOf<MatchEvent>();
		expectTypeOf<EventOfMachine<typeof rubberMachine>>().toEqualTypeOf<RubberEvent>();
		expectTypeOf<EventOfMachine<typeof officiatingMachine>>().toEqualTypeOf<OfficiatingEvent>();
		expectTypeOf<StateOfMachine<typeof tieMachine>>().toEqualTypeOf<
			(typeof TIE_STATUSES)[number]
		>();
		expect(tieMachine.states.length).toBeGreaterThan(0);
	});
});
