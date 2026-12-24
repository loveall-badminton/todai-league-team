export type SemifinalsReadinessParams = {
	x1TeamAId: string;
	x1TeamBId: string;
	x2TeamAId: string;
	x2TeamBId: string;
};

export type FifthPlaceReadinessParams = {
	x3TeamAId: string;
	x3TeamBId: string;
};

/**
 * 準決勝・5位決定戦を生成できるかどうかを返す。
 */
export function canGenerateSemifinals(params: SemifinalsReadinessParams): boolean {
	return getSemifinalsHint(params) === null;
}

/**
 * 準決勝生成ボタンを無効化する理由を人間が読める文字列で返す。
 * 生成可能な場合は null を返す。
 */
export function getSemifinalsHint(params: SemifinalsReadinessParams): string | null {
	const selected = [params.x1TeamAId, params.x1TeamBId, params.x2TeamAId, params.x2TeamBId].filter(
		Boolean
	);
	if (selected.length < 4) return '準決勝の全チームを選択してください';
	if (new Set(selected).size !== selected.length) {
		return '同じチームを複数の枠に選択することはできません';
	}
	return null;
}

export function canGenerateFifthPlace(params: FifthPlaceReadinessParams): boolean {
	return getFifthPlaceHint(params) === null;
}

export function getFifthPlaceHint(params: FifthPlaceReadinessParams): string | null {
	const selected = [params.x3TeamAId, params.x3TeamBId].filter(Boolean);
	if (selected.length < 2) return '5位決定戦の両チームを選択してください';
	if (new Set(selected).size !== selected.length) {
		return '同じチームを複数の枠に選択することはできません';
	}
	return null;
}

type SemiResult = { tieCode: string; status: string } | null | undefined;

function isSemiDone(t: SemiResult): boolean {
	return t?.status === 'finished' || t?.status === 'confirmed';
}

/**
 * 決勝・3位決定戦を生成できるかどうかを返す。
 * 両準決勝が finished/confirmed の場合のみ true。
 */
export function canGenerateFinals(semi1: SemiResult, semi2: SemiResult): boolean {
	return !!semi1 && !!semi2 && isSemiDone(semi1) && isSemiDone(semi2);
}

/**
 * 決勝生成ボタンを無効化する理由を返す。生成可能な場合は null を返す。
 */
export function getFinalsHint(semi1: SemiResult, semi2: SemiResult): string | null {
	if (!semi1 || !semi2) return '先に準決勝を生成してください';
	if (!isSemiDone(semi1) || !isSemiDone(semi2)) return '準決勝1・準決勝2の結果確定後に生成できます';
	return null;
}

// ── 準決勝・5位決定戦のチーム選択 ─────────────────────────────────────────────

export type SemifinalSelection = SemifinalsReadinessParams & FifthPlaceReadinessParams;

type Side = 'A' | 'B';
type TieTeams = { tieCode: string; teamAId: string | null; teamBId: string | null };
type StandingRow = { teamId: string; rank: number | null; requiresTiebreaker?: boolean };
type FinalsTeam = { id: string; name: string; shortName: string | null; groupCode: Side | null };

/** 選択の枠。tieCode と側から selection のキーを引く */
export const SELECTION_SLOTS = [
	{ tieCode: 'X-1', side: 'A', key: 'x1TeamAId' },
	{ tieCode: 'X-1', side: 'B', key: 'x1TeamBId' },
	{ tieCode: 'X-2', side: 'A', key: 'x2TeamAId' },
	{ tieCode: 'X-2', side: 'B', key: 'x2TeamBId' },
	{ tieCode: 'X-3', side: 'A', key: 'x3TeamAId' },
	{ tieCode: 'X-3', side: 'B', key: 'x3TeamBId' }
] as const satisfies readonly { tieCode: string; side: Side; key: keyof SemifinalSelection }[];

/** 順位から自動提案されたチーム。なければ '' */
export function suggestedTeamId(suggestions: TieTeams[], tieCode: string, side: Side): string {
	const suggestion = suggestions.find((tie) => tie.tieCode === tieCode);
	return (side === 'A' ? suggestion?.teamAId : suggestion?.teamBId) ?? '';
}

/** 選び直していない枠の初期値。作成済みのカードのチーム、なければ順位からの提案 */
export function seedSelection(ties: TieTeams[], suggestions: TieTeams[]): SemifinalSelection {
	const entries = SELECTION_SLOTS.map(({ tieCode, side, key }) => {
		const tie = ties.find((item) => item.tieCode === tieCode);
		const teamId = side === 'A' ? tie?.teamAId : tie?.teamBId;
		return [key, teamId ?? suggestedTeamId(suggestions, tieCode, side)] as const;
	});
	return Object.fromEntries(entries) as SemifinalSelection;
}

/** 順位から自動提案された候補と異なるチームが選ばれているか */
export function isSuggestionMismatch(
	suggestions: TieTeams[],
	tieCode: string,
	side: Side,
	selectedTeamId: string
): boolean {
	if (!selectedTeamId) return false;
	const suggested = suggestedTeamId(suggestions, tieCode, side);
	return !!suggested && suggested !== selectedTeamId;
}

/** 予選の順位の表示。同順位で順位決定戦が要るときは「暫定」を付ける */
export function standingLabel(standings: StandingRow[], teamId: string): string | null {
	const row = standings.find((standing) => standing.teamId === teamId);
	if (!row?.rank) return null;
	return row.requiresTiebreaker ? `暫定${row.rank}位` : `${row.rank}位`;
}

/** リーグのチームを順位順に並べ、「略称（A 1位）」の選択肢にする */
export function teamSelectItems(
	teams: FinalsTeam[],
	group: Side,
	groupStandings: StandingRow[],
	allStandings: StandingRow[]
): { value: string; label: string }[] {
	const rankOf = new Map(groupStandings.map((s) => [s.teamId, s.rank]));
	return teams
		.filter((team) => team.groupCode === group)
		.sort((a, b) => (rankOf.get(a.id) ?? Infinity) - (rankOf.get(b.id) ?? Infinity))
		.map((team) => {
			const rank = standingLabel(allStandings, team.id);
			return {
				value: team.id,
				label: `${team.shortName ?? team.name}${rank ? `（${team.groupCode} ${rank}）` : ''}`
			};
		});
}
