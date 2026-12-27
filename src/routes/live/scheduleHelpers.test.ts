import { describe, expect, test } from 'vitest';
import { groupTiesByPhase } from './scheduleHelpers';

// ─── groupTiesByPhase ─────────────────────────────────────────────────────────

describe('groupTiesByPhase', () => {
	test('returns empty array for empty input', () => {
		expect(groupTiesByPhase([])).toEqual([]);
	});

	test('single tie → one group', () => {
		const result = groupTiesByPhase([{ phase: 'group_a', id: '1' }]);
		expect(result).toHaveLength(1);
		expect(result[0].phase).toBe('group_a');
		expect(result[0].ties).toHaveLength(1);
	});

	test('two ties with same phase → one group with both', () => {
		const ties = [
			{ phase: 'group_a', id: '1' },
			{ phase: 'group_a', id: '2' }
		];
		const result = groupTiesByPhase(ties);
		expect(result).toHaveLength(1);
		expect(result[0].ties).toHaveLength(2);
	});

	test('ties with different phases → separate groups', () => {
		const ties = [
			{ phase: 'group_a', id: '1' },
			{ phase: 'group_b', id: '2' },
			{ phase: 'semifinal', id: '3' }
		];
		const result = groupTiesByPhase(ties);
		expect(result).toHaveLength(3);
		expect(result.map((g) => g.phase)).toEqual(['group_a', 'group_b', 'semifinal']);
	});

	test('orders phases as the tournament runs, not by schedule', () => {
		const ties = [
			{ phase: 'final', id: '1' },
			{ phase: 'third_place', id: '2' },
			{ phase: 'semifinal', id: '3' },
			{ phase: 'fifth_place', id: '4' },
			{ phase: 'group_b', id: '5' },
			{ phase: 'group_a', id: '6' },
			{ phase: 'final', id: '7' }
		];
		const result = groupTiesByPhase(ties);
		expect(result.map((g) => g.phase)).toEqual([
			'group_a',
			'group_b',
			'semifinal',
			'fifth_place',
			'third_place',
			'final'
		]);
		expect(result.at(-1)!.ties.map((t) => t.id)).toEqual(['1', '7']);
	});

	test('puts an unknown phase last', () => {
		const result = groupTiesByPhase([
			{ phase: 'exhibition', id: '1' },
			{ phase: 'group_a', id: '2' }
		]);
		expect(result.map((g) => g.phase)).toEqual(['group_a', 'exhibition']);
	});

	test('preserves tie insertion order within a group', () => {
		const ties = [
			{ phase: 'group_a', id: 'x1' },
			{ phase: 'group_b', id: 'y1' },
			{ phase: 'group_a', id: 'x2' }
		];
		const result = groupTiesByPhase(ties);
		const ga = result.find((g) => g.phase === 'group_a')!;
		expect(ga.ties.map((t) => t.id)).toEqual(['x1', 'x2']);
	});

	test('extra properties on ties are preserved', () => {
		const ties = [{ phase: 'semifinal', id: 's1', teamAName: 'A', teamBName: 'B' }];
		const result = groupTiesByPhase(ties);
		expect(result[0].ties[0]).toMatchObject({ id: 's1', teamAName: 'A' });
	});
});
