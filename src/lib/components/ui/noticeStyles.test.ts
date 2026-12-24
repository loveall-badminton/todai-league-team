import { describe, expect, test } from 'vitest';
import { noticeStyles } from './noticeStyles';

describe('noticeStyles', () => {
	test('defaults to info', () => {
		expect(noticeStyles()).toContain('bg-info-bg');
	});

	test.each(['neutral', 'info', 'success', 'warning', 'danger'] as const)(
		'%s uses theme tokens only',
		(tone) => {
			const classes = noticeStyles({ tone });
			expect(classes).toContain('rounded-element');
			expect(classes).not.toMatch(/-(amber|emerald|red|blue)-\d/);
		}
	);

	test('a class passed in replaces the radius', () => {
		expect(noticeStyles({ class: 'rounded-container' })).not.toContain('rounded-element');
	});
});
