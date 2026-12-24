import { describe, expect, it } from 'vitest';
import { byTimeAsc, splitLineupTies, splitOfficiatingTies, type TaskTie } from './taskLists';

function tie(id: string, status: string, start: string | null, due: string | null = null): TaskTie {
	return { id, status, scheduledStartAt: start, lineupDueAt: due };
}

describe('byTimeAsc', () => {
	it('puts earlier times first and unknown times last', () => {
		const times = ['10:00', null, '08:30', '09:15', null];
		expect(times.toSorted(byTimeAsc((t) => t))).toEqual(['08:30', '09:15', '10:00', null, null]);
	});
});

describe('splitLineupTies', () => {
	it('splits by lineup state and sorts each list by its own time', () => {
		const ties = [
			tie('p-late', 'lineup_pending', '09:00', '08:50'),
			tie('p-early', 'lineup_pending', '10:00', '08:20'),
			tie('s', 'lineup_submitted', '11:00'),
			tie('playing', 'playing', '09:30'),
			tie('done', 'confirmed', '08:00'),
			tie('cancelled', 'cancelled', '07:00'),
			tie('scheduled', 'scheduled', null)
		];
		const { pending, submitted, other } = splitLineupTies(ties);
		// 未提出は締め切りの早い順
		expect(pending.map((t) => t.id)).toEqual(['p-early', 'p-late']);
		expect(submitted.map((t) => t.id)).toEqual(['playing', 's']);
		// 中止は出さない
		expect(other.map((t) => t.id)).toEqual(['done', 'scheduled']);
	});
});

describe('splitOfficiatingTies', () => {
	const ties = [
		tie('t2', 'playing', '10:00'),
		tie('t1', 'playing', '09:00'),
		tie('t3', 'scheduled', null)
	];

	it('treats a tie as done once every rubber with a match has ended', () => {
		const { active, done } = splitOfficiatingTies(ties, {
			t1: [
				{ status: 'confirmed', matchId: 'm1' },
				{ status: 'cancelled', matchId: 'm2' },
				// 試合のない種目は数えない
				{ status: 'scheduled', matchId: null }
			],
			t2: [
				{ status: 'finished', matchId: 'm3' },
				{ status: 'playing', matchId: 'm4' }
			]
		});
		expect(done.map((t) => t.id)).toEqual(['t1']);
		expect(active.map((t) => t.id)).toEqual(['t2', 't3']);
	});

	it('keeps a tie without matches yet among the active ones', () => {
		const { active, done } = splitOfficiatingTies(ties, { t1: [], t2: [] });
		expect(done).toEqual([]);
		expect(active.map((t) => t.id)).toEqual(['t1', 't2', 't3']);
	});
});
