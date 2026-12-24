import { describe, expect, test } from 'vitest';
import { linkCardStyles } from './linkCardStyles';

describe('linkCardStyles', () => {
	test('defaults to the neutral card row', () => {
		expect(linkCardStyles()).toContain('border-border');
		expect(linkCardStyles()).toContain('rounded-element');
	});

	test('tones use theme tokens', () => {
		expect(linkCardStyles({ tone: 'warning' })).toContain('border-warning-border');
		expect(linkCardStyles({ tone: 'success' })).toContain('bg-success-bg/60');
	});

	test('a class passed in replaces the padding', () => {
		const classes = linkCardStyles({ class: 'p-3' });
		expect(classes).toContain('p-3');
		expect(classes).not.toContain('px-4');
	});
});
