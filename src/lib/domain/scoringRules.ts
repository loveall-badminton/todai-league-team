import type { GameScore, ScoringConfig, Side } from './types';
import { otherSide, scoreOfSide } from './service';

/** 得点ルール(ScoringConfig)だけで決まる判定。試合の状態は扱わない */

export function isGameWon(score: GameScore, side: Side, config: ScoringConfig): boolean {
	const own = scoreOfSide(score, side);
	const other = scoreOfSide(score, otherSide(side));
	if (own < config.pointsToWin) return false;
	// 上限点に先に届いた側が勝つ(相手も上限点なら、どちらも勝っていない不正なスコア)
	if (own === config.maxPoints) return other < config.maxPoints;
	return own - other >= config.winBy;
}

/**
 * 得点ルールの組み合わせの誤り。正しければ null。
 * 最大ゲーム数は「必要ゲーム数 × 2 − 1」に限る。ファイナルゲーム(エンドチェンジのあるゲーム)は
 * currentGameNo === maxGames で判定するので、それより多いと最後のゲームを見誤る。
 */
export function scoringConfigError(config: ScoringConfig): string | null {
	if (config.pointsToWin > config.maxPoints) return '勝利点は上限点以下にしてください。';
	if (config.maxGames !== config.gamesToWin * 2 - 1) {
		return `最大ゲーム数は、必要ゲーム数 × 2 − 1（${config.gamesToWin * 2 - 1}）にしてください。`;
	}
	if (config.midGameIntervalPoint > config.pointsToWin) {
		return 'インターバルの点数は勝利点以下にしてください。';
	}
	return null;
}

export function isMatchWon(
	gamesWon: { A: number; B: number },
	side: Side,
	config: ScoringConfig
): boolean {
	return gamesWon[side] >= config.gamesToWin;
}

/**
 * 終わったゲームのスコアなら勝った側。ルールどおりに進めて、そのスコアで終わることがありえる
 * ときだけ勝者を返す(21点制なら 21-10、22-20、30-29 は終わったスコア。25-10 や 21-20 は違う)。
 */
export function completedGameWinner(score: GameScore, config: ScoringConfig): Side | null {
	for (const side of ['A', 'B'] as const) {
		const own = score[side];
		const other = score[otherSide(side)];
		const winningScore = Math.max(
			config.pointsToWin,
			Math.min(other + config.winBy, config.maxPoints)
		);
		if (other >= 0 && own === winningScore && other < own) return side;
	}
	return null;
}
