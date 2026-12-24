import { describe, expect, test } from 'vitest';
import { UNDOABLE_EVENT_TYPES, findLastEffectiveEvent, findUndoTarget } from './undo';

describe('findUndoTarget', () => {
	test('returns null for empty event list', () => {
		expect(findUndoTarget([])).toBeNull();
	});

	test('returns null when no events match undoable types', () => {
		const events = [
			{ eventType: 'undo_applied', seqNo: 1, targetSeqNo: null },
			{ eventType: 'let_called', seqNo: 2, targetSeqNo: null }
		];
		expect(findUndoTarget(events)).toBeNull();
	});

	test('returns the most recent undoable event', () => {
		const events = [
			{ eventType: 'match_started', seqNo: 1, targetSeqNo: null },
			{ eventType: 'rally_won', seqNo: 2, targetSeqNo: null },
			{ eventType: 'rally_won', seqNo: 3, targetSeqNo: null }
		];
		expect(findUndoTarget(events)?.seqNo).toBe(3);
	});

	test('skips events that have already been undone', () => {
		const events = [
			{ eventType: 'rally_won', seqNo: 1, targetSeqNo: null },
			{ eventType: 'rally_won', seqNo: 2, targetSeqNo: null },
			{ eventType: 'undo_applied', seqNo: 3, targetSeqNo: 2 } // undoes seqNo=2
		];
		// seqNo=2 is undone; should return seqNo=1
		expect(findUndoTarget(events)?.seqNo).toBe(1);
	});

	test('skips multiple already-undone events', () => {
		const events = [
			{ eventType: 'match_started', seqNo: 1, targetSeqNo: null },
			{ eventType: 'rally_won', seqNo: 2, targetSeqNo: null },
			{ eventType: 'rally_won', seqNo: 3, targetSeqNo: null },
			{ eventType: 'undo_applied', seqNo: 4, targetSeqNo: 3 },
			{ eventType: 'undo_applied', seqNo: 5, targetSeqNo: 2 }
		];
		expect(findUndoTarget(events)?.seqNo).toBe(1);
	});

	test('returns null when all undoable events have been undone', () => {
		const events = [
			{ eventType: 'rally_won', seqNo: 1, targetSeqNo: null },
			{ eventType: 'undo_applied', seqNo: 2, targetSeqNo: 1 }
		];
		expect(findUndoTarget(events)).toBeNull();
	});

	test('does not treat undo_applied itself as undoable', () => {
		const events = [{ eventType: 'undo_applied', seqNo: 1, targetSeqNo: null }];
		expect(findUndoTarget(events)).toBeNull();
	});

	test('works with all undoable event types', () => {
		for (const eventType of UNDOABLE_EVENT_TYPES) {
			const events = [{ eventType, seqNo: 1, targetSeqNo: null }];
			expect(findUndoTarget(events)?.eventType).toBe(eventType);
		}
	});

	test('sequential undo: undo most recent, then undo next most recent', () => {
		const events: { eventType: string; seqNo: number; targetSeqNo: number | null }[] = [
			{ eventType: 'rally_won', seqNo: 1, targetSeqNo: null },
			{ eventType: 'rally_won', seqNo: 2, targetSeqNo: null },
			{ eventType: 'rally_won', seqNo: 3, targetSeqNo: null }
		];
		expect(findUndoTarget(events)?.seqNo).toBe(3);
		events.push({ eventType: 'undo_applied', seqNo: 4, targetSeqNo: 3 });
		expect(findUndoTarget(events)?.seqNo).toBe(2);
		events.push({ eventType: 'undo_applied', seqNo: 5, targetSeqNo: 2 });
		expect(findUndoTarget(events)?.seqNo).toBe(1);
		events.push({ eventType: 'undo_applied', seqNo: 6, targetSeqNo: 1 });
		expect(findUndoTarget(events)).toBeNull();
	});

	test('undo across mixed event types respects LIFO order', () => {
		const events: { eventType: string; seqNo: number; targetSeqNo: number | null }[] = [
			{ eventType: 'match_started', seqNo: 1, targetSeqNo: null },
			{ eventType: 'rally_won', seqNo: 2, targetSeqNo: null },
			{ eventType: 'match_suspended', seqNo: 3, targetSeqNo: null },
			{ eventType: 'match_resumed', seqNo: 4, targetSeqNo: null },
			{ eventType: 'rally_won', seqNo: 5, targetSeqNo: null },
			{ eventType: 'correction_applied', seqNo: 6, targetSeqNo: null }
		];
		expect(findUndoTarget(events)?.seqNo).toBe(6);
		events.push({ eventType: 'undo_applied', seqNo: 7, targetSeqNo: 6 });
		expect(findUndoTarget(events)?.seqNo).toBe(5);
		events.push({ eventType: 'undo_applied', seqNo: 8, targetSeqNo: 5 });
		expect(findUndoTarget(events)?.seqNo).toBe(4);
		events.push({ eventType: 'undo_applied', seqNo: 9, targetSeqNo: 4 });
		expect(findUndoTarget(events)?.seqNo).toBe(3);
	});

	test('undo_applied with null targetSeqNo does not affect filtering', () => {
		const events = [
			{ eventType: 'rally_won', seqNo: 1, targetSeqNo: null },
			{ eventType: 'undo_applied', seqNo: 2, targetSeqNo: null }
		];
		expect(findUndoTarget(events)?.seqNo).toBe(1);
	});

	test('returns most recent undoable event ignoring non-undoable in between', () => {
		const events = [
			{ eventType: 'rally_won', seqNo: 1, targetSeqNo: null },
			{ eventType: 'let_called', seqNo: 2, targetSeqNo: null },
			{ eventType: 'let_called', seqNo: 3, targetSeqNo: null },
			{ eventType: 'rally_won', seqNo: 4, targetSeqNo: null }
		];
		expect(findUndoTarget(events)?.seqNo).toBe(4);
	});

	test('targets the retirement itself, not the rally before it', () => {
		const events = [
			{ eventType: 'match_started', seqNo: 1, targetSeqNo: null },
			{ eventType: 'rally_won', seqNo: 2, targetSeqNo: null },
			{ eventType: 'side_retired', seqNo: 3, targetSeqNo: null }
		];
		expect(findUndoTarget(events)?.seqNo).toBe(3);
		expect(findLastEffectiveEvent(events)?.eventType).toBe('side_retired');
	});

	test('targets a forfeit', () => {
		const events = [{ eventType: 'side_forfeited', seqNo: 1, targetSeqNo: null }];
		expect(findUndoTarget(events)?.seqNo).toBe(1);
	});

	test('returns null for an event type it does not know', () => {
		const events = [{ eventType: 'unknown_event', seqNo: 1, targetSeqNo: null }];
		expect(findUndoTarget(events)).toBeNull();
	});

	test('skips a confirmation that was later withdrawn', () => {
		const events = [
			{ eventType: 'rally_won', seqNo: 1, targetSeqNo: null },
			{ eventType: 'match_confirmed', seqNo: 2, targetSeqNo: null },
			{ eventType: 'match_unconfirmed', seqNo: 3, targetSeqNo: null }
		];
		expect(findUndoTarget(events)?.seqNo).toBe(1);
	});

	test('does not depend on the order of the list', () => {
		const events = [
			{ eventType: 'rally_won', seqNo: 2, targetSeqNo: null },
			{ eventType: 'match_started', seqNo: 1, targetSeqNo: null }
		];
		expect(findUndoTarget(events)?.seqNo).toBe(2);
	});
});
