import { describe, expect, it } from 'vitest';
import { splitPhrases } from './phrases';

describe('splitPhrases', () => {
	it('splits Japanese at phrase boundaries and keeps every character', () => {
		const text = '要対応の審判担当はありません';
		const phrases = splitPhrases(text);
		expect(phrases.length).toBeGreaterThan(1);
		expect(phrases.join('')).toBe(text);
		// 「ありません」の途中では切らない
		expect(phrases.some((p) => p.includes('ありません'))).toBe(true);
	});

	it('returns nothing for an empty string', () => {
		expect(splitPhrases('')).toEqual([]);
	});
});
