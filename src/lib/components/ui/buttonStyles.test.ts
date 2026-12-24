import { describe, expect, it } from 'vitest';
import { buttonStyles } from './buttonStyles';

describe('buttonStyles', () => {
	it('lets the size decide the corners of a small table button', () => {
		const classes = buttonStyles({ variant: 'successSoft', size: 'xs' }).split(' ');
		expect(classes).toContain('rounded-control');
		expect(classes).not.toContain('rounded-element');
		expect(classes).toContain('bg-success-bg');
	});

	it('keeps a tap-sized padding on text-only destructive buttons', () => {
		const classes = buttonStyles({ variant: 'dangerLink', size: 'sm' }).split(' ');
		expect(classes).toEqual(expect.arrayContaining(['text-danger', 'px-3', 'py-3', 'text-xs']));
	});
});
