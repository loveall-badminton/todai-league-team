import { describe, expect, test } from 'vitest';
import {
	groupBadgeTone,
	statusBadgeProps,
	statusDotClass,
	statusTextClass,
	statusTone
} from './statusTone';

describe('statusTone', () => {
	test.each([
		['scheduled', 'upcoming'],
		['lineup_pending', 'waiting'],
		['lineup_submitted', 'attention'],
		['playing', 'live'],
		['finished', 'attention'],
		['confirmed', 'done'],
		['cancelled', 'danger'],
		['not_ready', 'upcoming'],
		['called', 'waiting'],
		['interval', 'live'],
		['suspended', 'attention'],
		['retired', 'danger'],
		['skipped', 'done'],
		['draft', 'upcoming'],
		['submitted', 'waiting'],
		['locked', 'done'],
		['revealed', 'done']
	])('%s → %s', (status, tone) => {
		expect(statusTone(status)).toBe(tone);
	});

	test('unknown, null and undefined fall back to upcoming', () => {
		expect(statusTone('totally_unknown')).toBe('upcoming');
		expect(statusTone(null)).toBe('upcoming');
		expect(statusTone(undefined)).toBe('upcoming');
	});

	test('what the admin must act on shares one tone', () => {
		expect(statusTone('lineup_submitted')).toBe(statusTone('finished'));
	});
});

describe('statusBadgeProps', () => {
	test('playing and confirmed look different', () => {
		expect(statusBadgeProps('playing')).not.toEqual(statusBadgeProps('confirmed'));
		expect(statusBadgeProps('playing')).toEqual({ tone: 'success', variant: 'solid' });
		expect(statusBadgeProps('confirmed')).toEqual({ tone: 'neutral', variant: 'subtle' });
	});

	test('waiting on a team and waiting on the admin look different', () => {
		expect(statusBadgeProps('lineup_pending')).toEqual({ tone: 'info', variant: 'subtle' });
		expect(statusBadgeProps('lineup_submitted')).toEqual({ tone: 'warning', variant: 'subtle' });
	});

	test('every tone has a badge', () => {
		for (const status of ['scheduled', 'cancelled']) {
			expect(statusBadgeProps(status).tone).toBeTruthy();
		}
	});
});

describe('statusTextClass / statusDotClass', () => {
	test('use theme tokens, not palette names', () => {
		expect(statusTextClass('playing')).toBe('font-normal text-success');
		expect(statusTextClass('finished')).toBe('text-warning');
		expect(statusTextClass('confirmed')).toBe('text-muted-foreground');
		expect(statusTextClass('lineup_pending')).toBe('text-info');
		expect(statusTextClass('cancelled')).toBe('text-danger');
		expect(statusTextClass('scheduled')).toBe('text-muted');
		expect(statusDotClass('playing')).toBe('motion-safe:animate-pulse bg-success-solid');
		expect(statusDotClass('finished')).toBe('bg-warning-solid');
		expect(statusDotClass('confirmed')).toBe('bg-zinc-300');
		expect(statusDotClass('lineup_pending')).toBe('bg-info-solid');
		expect(statusDotClass('cancelled')).toBe('bg-danger-border');
		expect(statusDotClass('scheduled')).toBe('ring-1 ring-zinc-400 ring-inset');
	});
});

describe('groupBadgeTone', () => {
	test('the leagues take the court A and B colours, anything else neutral', () => {
		expect(groupBadgeTone('A')).toBe('courtA');
		expect(groupBadgeTone('B')).toBe('courtB');
		expect(groupBadgeTone(null)).toBe('neutral');
		expect(groupBadgeTone('C')).toBe('neutral');
	});
});
