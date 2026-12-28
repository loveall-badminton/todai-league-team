import { describe, expect, test } from 'vitest';
import { doublesPlayers, midGame } from '../../../stories/fixtures/match';
import {
	pendingEventId,
	planUndo,
	withPendingScores,
	type PendingAction,
	type PendingScore
} from './pendingScores';
import type { RefereeLiveView } from './refereeRealtime';

// 第 1 ゲームの途中、A が 9-6 でリード
const server: RefereeLiveView = {
	state: midGame.state,
	events: midGame.events.map((e) => ({ ...e, id: `e${e.seqNo}` }))
};
const base = server.state.lastSeqNo;

let n = 0;
function item(action: PendingAction, observedSeqNo: number, attempted = false): PendingScore {
	n += 1;
	return {
		key: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
		label: action.type,
		observedSeqNo,
		at: '2026-12-01T10:00:00.000Z',
		attempted,
		action
	};
}

function score(view: RefereeLiveView) {
	const game = view.state.games.find((g) => g.gameNo === view.state.currentGameNo)!;
	return `${game.score.A}-${game.score.B}`;
}

describe('withPendingScores', () => {
	test('lays unsent points on top of the recorded state, in order', () => {
		const items = [
			item({ type: 'rally_won', side: 'A' }, base),
			item({ type: 'rally_won', side: 'B' }, base + 1)
		];
		const view = withPendingScores(server, items, doublesPlayers);

		expect(score(server)).toBe('9-6');
		expect(score(view)).toBe('10-7');
		expect(view.shown).toBe(2);
		expect(view.blocked).toBe(false);
		expect(view.state.lastSeqNo).toBe(base + 2);
		expect(view.events.slice(-2).map((e) => e.id)).toEqual(items.map((i) => pendingEventId(i.key)));
		expect(view.events.at(-1)).toMatchObject({
			eventType: 'rally_won',
			side: 'B',
			scoreAAfter: 10
		});
	});

	test('skips points the server has already recorded', () => {
		const recorded = item({ type: 'rally_won', side: 'A' }, base - 1, true);
		const next = item({ type: 'rally_won', side: 'A' }, base);
		const view = withPendingScores(server, [recorded, next], doublesPlayers);

		expect(score(view)).toBe('10-6');
		expect(view.shown).toBe(1);
	});

	test('stops at a point it cannot lay on the state, and accepts nothing after it', () => {
		const ahead = withPendingScores(
			server,
			[item({ type: 'rally_won', side: 'A' }, base + 1)],
			doublesPlayers
		);
		expect(ahead).toMatchObject({ shown: 0, blocked: true });
		expect(score(ahead)).toBe('9-6');

		const undoOfRecorded = withPendingScores(
			server,
			[item({ type: 'undo' }, base), item({ type: 'rally_won', side: 'A' }, base + 1)],
			doublesPlayers
		);
		expect(undoOfRecorded).toMatchObject({ shown: 0, blocked: true });
	});

	test('shows an undo of an unsent point at once', () => {
		const point = item({ type: 'rally_won', side: 'B' }, base, true);
		const shown = withPendingScores(server, [point], doublesPlayers);
		const undo = item({ type: 'undo', restoreState: shown.before.get(base + 1) }, base + 1);

		const view = withPendingScores(server, [point, undo], doublesPlayers);

		expect(score(view)).toBe('9-6');
		expect(view.events.at(-1)).toMatchObject({ eventType: 'undo_applied', targetSeqNo: base + 1 });
	});
});

describe('planUndo', () => {
	test('removes the last point from the device when it was never sent', () => {
		const sent = item({ type: 'rally_won', side: 'A' }, base, true);
		const unsent = item({ type: 'rally_won', side: 'A' }, base + 1);
		const view = withPendingScores(server, [sent, unsent], doublesPlayers);

		expect(planUndo(view, [sent, unsent])).toEqual({ kind: 'remove' });
	});

	test('sends an undo with the state to show when the point may have been sent', () => {
		const sent = item({ type: 'rally_won', side: 'A' }, base, true);
		const view = withPendingScores(server, [sent], doublesPlayers);

		const plan = planUndo(view, [sent]);

		expect(plan).toMatchObject({ kind: 'send', action: { type: 'undo' } });
		expect(plan?.kind === 'send' && plan.action.restoreState).toEqual(server.state);
	});

	test('sends an undo without a state to show when the point is already recorded', () => {
		const view = withPendingScores(server, [], doublesPlayers);

		expect(planUndo(view, [])).toEqual({
			kind: 'send',
			action: { type: 'undo', restoreState: undefined }
		});
	});
});
