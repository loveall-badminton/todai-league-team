import { describe, expect, it } from 'vitest';
import { actionReason, groupDashboardTies, UPCOMING_LIMIT } from './dashboardTies';

const tie = (id: string, status: string) => ({ id, status });

describe('groupDashboardTies', () => {
	it('puts ties waiting for the admin first, apart from playing and upcoming ones', () => {
		const groups = groupDashboardTies([
			tie('a1', 'confirmed'),
			tie('a2', 'finished'),
			tie('a3', 'playing'),
			tie('a4', 'lineup_submitted'),
			tie('a5', 'lineup_pending'),
			tie('a6', 'scheduled'),
			tie('a7', 'cancelled')
		]);
		expect(groups.needsAction.map((t) => t.id)).toEqual(['a2', 'a4']);
		expect(groups.playing.map((t) => t.id)).toEqual(['a3']);
		// 確定済み・中止は出さない
		expect(groups.upcoming.map((t) => t.id)).toEqual(['a5', 'a6']);
	});

	it('shows only the next few upcoming ties', () => {
		const ties = Array.from({ length: 15 }, (_, i) => tie(`t${i}`, 'scheduled'));
		expect(groupDashboardTies(ties).upcoming).toHaveLength(UPCOMING_LIMIT);
	});
});

describe('actionReason', () => {
	it('names what the admin has to do', () => {
		expect(actionReason('finished')).toBe('結果確認待ち');
		expect(actionReason('lineup_submitted')).toBe('オーダー承認待ち');
		expect(actionReason('playing')).toBeNull();
	});
});
