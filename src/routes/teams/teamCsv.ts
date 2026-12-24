import Papa from 'papaparse';
import * as v from 'valibot';

// 選手一覧 CSV(/teams/export が書き出す形): チーム名, 略称, リーグ, 選手名, 性別
const CsvRow = v.object({
	teamName: v.pipe(v.string(), v.trim(), v.nonEmpty()),
	playerName: v.pipe(v.string(), v.trim(), v.nonEmpty()),
	gender: v.picklist(['male', 'female', 'unknown'])
});

export type TeamCsvEntry = v.InferOutput<typeof CsvRow>;

const genderLabelMap: Record<string, TeamCsvEntry['gender']> = {
	男性: 'male',
	女性: 'female',
	未設定: 'unknown'
};

/**
 * 選手一覧 CSV を読む。1 行目は見出し。チーム名か選手名が空の行は飛ばす。
 * 引用符の中の改行・カンマ・"" は papaparse が解釈する。Excel が付ける BOM は外す。
 */
export function parseTeamCsv(text: string): { entries: TeamCsvEntry[]; errors: string[] } {
	const { data: rows } = Papa.parse<string[]>(text.replace(/^\uFEFF/, ''), {
		skipEmptyLines: 'greedy'
	});
	if (rows.length < 2) throw new Error('データがありません');

	const entries: TeamCsvEntry[] = [];
	const errors: string[] = [];
	for (let i = 1; i < rows.length; i++) {
		const parts = rows[i];
		const teamName = parts[0]?.trim() ?? '';
		const playerName = parts[3]?.trim() ?? '';
		if (!teamName || !playerName) continue;

		const gender = genderLabelMap[parts[4]?.trim() ?? ''] ?? 'unknown';
		const result = v.safeParse(CsvRow, { teamName, playerName, gender });
		if (!result.success) {
			errors.push(`${i + 1}行目: ${result.issues.map((issue) => issue.message).join(', ')}`);
			continue;
		}
		entries.push(result.output);
	}
	return { entries, errors };
}
