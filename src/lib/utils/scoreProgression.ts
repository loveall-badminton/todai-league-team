export type ScorePoint = { gameNo: number; scoreA: number; scoreB: number };
export type SeriesPoint = { x: number; y: number };

export type ProgressionEvent = {
	type: string;
	seqNo: number;
	gameNo: number | null;
	scoreA: number | null;
	scoreB: number | null;
	targetSeqNo: number | null;
};

/**
 * イベント列からスコア推移ポイント列を構築する。
 *
 * - `undo`/`undo_applied` は、`[targetSeqNo, undoSeqNo)` の範囲の
 *   `rally_won` をすべて無効化する（取り消し前の状態への巻き戻しにより
 *   後続ラリーも無効になるため）
 * - `result_entered`(紙の結果の入力)より前の `rally_won` は描かない(紙の記録で置き換えたため)
 * - seqNo 昇順に処理することを前提とする
 */
export function buildProgressionFromEvents(events: ProgressionEvent[]): ScorePoint[] {
	const excludedRanges: Array<{ start: number; end: number }> = [];
	for (const e of events) {
		if ((e.type === 'undo_applied' || e.type === 'undo') && e.targetSeqNo != null) {
			excludedRanges.push({ start: e.targetSeqNo, end: e.seqNo });
		}
	}
	// 紙の結果の入力(result_entered)は、それまでの経過を置き換える。前のラリーは描かない
	const paperResult = events.findLast(
		(e) => e.type === 'result_entered' && !isSeqNoExcluded(e.seqNo, excludedRanges)
	);
	const points: ScorePoint[] = [];
	for (const e of events) {
		if (paperResult && e.seqNo < paperResult.seqNo) continue;
		if (
			e.type === 'rally_won' &&
			e.gameNo != null &&
			e.scoreA != null &&
			e.scoreB != null &&
			!isSeqNoExcluded(e.seqNo, excludedRanges)
		) {
			points.push({ gameNo: e.gameNo, scoreA: e.scoreA, scoreB: e.scoreB });
		}
	}
	return points;
}

function isSeqNoExcluded(seqNo: number, ranges: Array<{ start: number; end: number }>) {
	return ranges.some((range) => seqNo >= range.start && seqNo < range.end);
}

export function getScoreProgressionGameNos(points: ScorePoint[]): number[] {
	return [...new Set(points.map((point) => point.gameNo))].sort((a, b) => a - b);
}

export function filterScorePointsByGame(points: ScorePoint[], gameNo: number | null): ScorePoint[] {
	return gameNo == null ? points : points.filter((point) => point.gameNo === gameNo);
}

/**
 * スコア推移チャート用のデータ系列を構築する。
 *
 * - 最後のゲームのポイントだけを対象にする
 * - 連続して同一スコアのエントリを除去する
 * - 原点 (0–0) を先頭に付加する
 */
export function buildScoreProgressionSeries(
	points: ScorePoint[]
): { a: SeriesPoint[]; b: SeriesPoint[] } | null {
	if (points.length === 0) return null;

	const lastGame = points[points.length - 1].gameNo;
	const raw = filterScorePointsByGame(points, lastGame);
	const deduped = raw.filter(
		(p, i) => i === 0 || p.scoreA !== raw[i - 1].scoreA || p.scoreB !== raw[i - 1].scoreB
	);
	const withOrigin = [{ scoreA: 0, scoreB: 0 }, ...deduped];

	return {
		a: withOrigin.map((p, i) => ({ x: i, y: p.scoreA })),
		b: withOrigin.map((p, i) => ({ x: i, y: p.scoreB }))
	};
}
