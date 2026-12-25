import { describe, expect, test } from 'vitest';
import {
	formatDurationMin,
	formatTimeOfDay,
	parseHhMm,
	subtractMinutesFromHhMm,
	toTimestamp,
	tournamentDateBaseMs
} from './timeOfDay';

describe('parseHhMm', () => {
	test('parses valid HH:mm strings', () => {
		expect(parseHhMm('08:30')).toEqual({ hours: 8, minutes: 30 });
		expect(parseHhMm('8:30')).toEqual({ hours: 8, minutes: 30 });
		expect(parseHhMm('23:59')).toEqual({ hours: 23, minutes: 59 });
		expect(parseHhMm('00:00')).toEqual({ hours: 0, minutes: 0 });
	});

	test('rejects non-HH:mm strings', () => {
		expect(parseHhMm('24:00')).toBeNull();
		expect(parseHhMm('08:60')).toBeNull();
		expect(parseHhMm('2025-06-01T10:00:00.000Z')).toBeNull();
		expect(parseHhMm('abc')).toBeNull();
		expect(parseHhMm('')).toBeNull();
	});
});

describe('toTimestamp', () => {
	test('interprets HH:mm as the same local day as the base timestamp', () => {
		const base = new Date(2026, 6, 4, 12, 0).getTime();
		const result = toTimestamp('08:30', base);
		expect(result).toBe(new Date(2026, 6, 4, 8, 30).getTime());
	});

	test('parses ISO datetime strings', () => {
		expect(toTimestamp('2026-07-04T08:30:00.000Z')).toBe(Date.parse('2026-07-04T08:30:00.000Z'));
	});

	test('returns null for unparseable values', () => {
		expect(toTimestamp('not-a-date')).toBeNull();
	});
});

describe('tournamentDateBaseMs', () => {
	test('returns midnight of the given YYYY-MM-DD date', () => {
		expect(tournamentDateBaseMs('2026-07-04')).toBe(new Date(2026, 6, 4, 0, 0, 0).getTime());
	});

	test('falls back to now when unset', () => {
		const before = Date.now();
		const result = tournamentDateBaseMs(null);
		const after = Date.now();
		expect(result).toBeGreaterThanOrEqual(before);
		expect(result).toBeLessThanOrEqual(after);
		expect(tournamentDateBaseMs(undefined)).toBeGreaterThanOrEqual(before);
	});

	test('falls back to now for an unparseable date', () => {
		const before = Date.now();
		const result = tournamentDateBaseMs('not-a-date');
		expect(result).toBeGreaterThanOrEqual(before);
	});

	test('combined with toTimestamp, interprets HH:mm as occurring on the tournament date', () => {
		const base = tournamentDateBaseMs('2026-08-15');
		const result = toTimestamp('08:30', base);
		expect(result).toBe(new Date(2026, 7, 15, 8, 30).getTime());
	});
});

describe('subtractMinutesFromHhMm', () => {
	test('subtracts minutes within the same day', () => {
		expect(subtractMinutesFromHhMm('08:30', 10)).toBe('08:20');
		expect(subtractMinutesFromHhMm('08:30', 0)).toBe('08:30');
	});

	test('wraps around midnight', () => {
		expect(subtractMinutesFromHhMm('00:05', 10)).toBe('23:55');
	});

	test('returns null for non-HH:mm input', () => {
		expect(subtractMinutesFromHhMm('2025-06-01T10:00:00.000Z', 10)).toBeNull();
	});
});

describe('formatDurationMin', () => {
	test('under an hour stays in minutes', () => {
		expect(formatDurationMin(1)).toBe('1分');
		expect(formatDurationMin(59)).toBe('59分');
	});

	test('exact hours omit minutes', () => {
		expect(formatDurationMin(60)).toBe('1時間');
		expect(formatDurationMin(120)).toBe('2時間');
	});

	test('hours and minutes combined', () => {
		expect(formatDurationMin(61)).toBe('1時間1分');
		expect(formatDurationMin(150)).toBe('2時間30分');
	});
});

describe('formatTimeOfDay', () => {
	test('pads HH:mm to two digits', () => {
		expect(formatTimeOfDay('9:05')).toBe('09:05');
		expect(formatTimeOfDay('13:30')).toBe('13:30');
	});

	test('shows an ISO date-time as the time in Japan', () => {
		expect(formatTimeOfDay('2026-12-23T00:59:03.929Z')).toBe('09:59');
	});

	test('leaves anything else as it is', () => {
		expect(formatTimeOfDay('午前')).toBe('午前');
	});
});
