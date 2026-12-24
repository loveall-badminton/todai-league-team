import Papa from 'papaparse';
import { describe, expect, test } from 'vitest';
import { parseTeamCsv } from './teamCsv';

const HEADER = 'チーム名,略称,リーグ,選手名,性別';

describe('parseTeamCsv', () => {
	test('reads team, player and gender, skipping the header and rows without a player', () => {
		const { entries, errors } = parseTeamCsv(
			[HEADER, 'A大学,A,A,山田,男性', 'A大学,A,A,,', 'B大学,,B,佐藤,女性', 'B大学,,B,鈴木,'].join(
				'\r\n'
			)
		);

		expect(errors).toEqual([]);
		expect(entries).toEqual([
			{ teamName: 'A大学', playerName: '山田', gender: 'male' },
			{ teamName: 'B大学', playerName: '佐藤', gender: 'female' },
			{ teamName: 'B大学', playerName: '鈴木', gender: 'unknown' }
		]);
	});

	test('reads quoted cells with commas, quotes and line breaks, and a BOM', () => {
		const csv =
			'\uFEFF' +
			[
				HEADER,
				'"東大, 本郷","","A","名前に""引用符""",男性',
				'"改行\nのあるチーム",,B,田中,女性'
			].join('\n');

		expect(parseTeamCsv(csv).entries).toEqual([
			{ teamName: '東大, 本郷', playerName: '名前に"引用符"', gender: 'male' },
			{ teamName: '改行\nのあるチーム', playerName: '田中', gender: 'female' }
		]);
	});

	test('reads back what the export writes', () => {
		const exported =
			'\uFEFF' +
			Papa.unparse(
				[
					['チーム名', '略称', 'リーグ', '選手名', '性別'],
					['C, "大学"', 'C', 'A', '高橋', '未設定']
				],
				{ quotes: true, newline: '\r\n' }
			);

		expect(parseTeamCsv(exported).entries).toEqual([
			{ teamName: 'C, "大学"', playerName: '高橋', gender: 'unknown' }
		]);
	});

	test('rejects a file with no data rows', () => {
		expect(() => parseTeamCsv(`${HEADER}\r\n\r\n`)).toThrow('データがありません');
	});
});
