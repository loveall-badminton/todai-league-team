export function rubberStatusTextClass(status: string): string {
	return (
		(
			{
				not_ready: 'text-zinc-400',
				ready: 'text-violet-600',
				scheduled: 'text-zinc-600',
				playing: 'text-green-700 font-medium',
				finished: 'text-orange-700',
				confirmed: 'text-emerald-700 font-medium',
				skipped: 'text-zinc-400',
				cancelled: 'text-red-600'
			} as Record<string, string>
		)[status] ?? 'text-zinc-500'
	);
}

export function submissionBadgeColor(
	status: string | null | undefined
): 'zinc' | 'blue' | 'violet' | 'emerald' {
	const map: Record<string, 'zinc' | 'blue' | 'violet' | 'emerald'> = {
		draft: 'zinc',
		submitted: 'blue',
		locked: 'violet',
		revealed: 'emerald'
	};
	return status ? (map[status] ?? 'zinc') : 'zinc';
}

export function getCurrentWorkflowStep(status: string, bothLineupsApproved = false): number {
	if (status === 'scheduled' || status === 'lineup_pending') return 1;
	if (status === 'lineup_submitted') return bothLineupsApproved ? 3 : 2;
	if (status === 'playing') return 4;
	if (status === 'finished' || status === 'confirmed') return 5;
	return 0;
}

/** 紙の結果の入力欄の1行(1ゲーム)。数値欄は空だと null か '' になる */
export type PaperGameRow = { a: number | string | null; b: number | string | null };

function toScore(value: number | string | null): number | null {
	if (value === null || value === '') return null;
	const score = Number(value);
	return Number.isFinite(score) ? score : null;
}

/**
 * 紙の結果の入力欄から、ゲームスコアの並びを作る。両方空の行は入れない(2ゲームで決まった試合は
 * 第3ゲームを空ける)。入力の抜けがあれば、その理由を返す。スコアとしての正しさはサーバーが確かめる。
 */
export function paperGamesFromRows(rows: PaperGameRow[]): { A: number; B: number }[] | string {
	const games: { A: number; B: number }[] = [];
	let skipped = 0;
	for (const [index, row] of rows.entries()) {
		const a = toScore(row.a);
		const b = toScore(row.b);
		if (a === null && b === null) {
			skipped += 1;
			continue;
		}
		if (a === null || b === null) return `第${index + 1}ゲームのスコアを両方入力してください`;
		if (skipped > 0) return `第${index}ゲームが空いています`;
		games.push({ A: a, B: b });
	}
	if (games.length === 0) return 'ゲームのスコアを入力してください';
	return games;
}
