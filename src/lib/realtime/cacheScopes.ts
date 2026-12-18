/**
 * L2 エントリキャッシュ(LiveBoard DO)の「対象」を表すスコープ文字列。
 *
 * スコア更新メッセージは matchId を持つので、その試合を含むエントリだけを失効させる。
 * キャッシュ側(tie-detail 等)は自分が依存する試合のスコープを PUT 時に申告する。
 * クライアント・サーバー・DO の3者で同じ書式を使うため共有モジュールに置く。
 */
export function matchScope(matchId: string): string {
	return `match:${matchId}`;
}

/**
 * 公開ルバーの matchId 一覧からスコープを作る。
 * 1つでも matchId が未割り当て(null)のルバーがあると、後から割り当てられた試合の
 * スコア更新を取りこぼす恐れがあるため null(=全スコア更新で失効)を返す。
 * ルバーが1つも無い場合も同様に null(試合が後から作られる可能性がある)。
 */
export function matchScopesForRubbers(
	rubbers: readonly { matchId: string | null }[]
): string[] | null {
	if (rubbers.length === 0) return null;
	const scopes: string[] = [];
	for (const rubber of rubbers) {
		if (!rubber.matchId) return null;
		scopes.push(matchScope(rubber.matchId));
	}
	return scopes;
}
