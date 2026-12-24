import { describe, expect, test } from 'vitest';
import { cn } from './cn';
import { tv } from './tv';

describe('cn with the theme scale', () => {
	test('a later radius replaces an earlier one, including the theme steps', () => {
		expect(cn('rounded-element', 'rounded-full')).toBe('rounded-full');
		expect(cn('rounded-container', 'rounded-control')).toBe('rounded-control');
	});

	test('text-2xs is a font size, so it does not drop a text colour', () => {
		expect(cn('text-2xs', 'text-muted')).toBe('text-2xs text-muted');
		expect(cn('text-2xs', 'text-sm')).toBe('text-sm');
	});

	test('theme colours replace each other', () => {
		expect(cn('bg-success-soft', 'bg-white')).toBe('bg-white');
		expect(cn('text-warning', 'text-xs')).toBe('text-warning text-xs');
	});
});

describe('tv with the theme scale', () => {
	test('a class passed in replaces the base radius', () => {
		const box = tv({ base: 'rounded-element border' });
		expect(box({ class: 'rounded-full' })).toBe('border rounded-full');
	});
});
