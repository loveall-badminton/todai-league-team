import type { GameScore, GameState, ScoringConfig, Side } from './types';
import { completedGameWinner, isMatchWon } from './scoringRules';

export type EnteredResult =
	| { ok: true; games: GameState[]; gamesWon: { A: number; B: number }; winnerSide: Side }
	| { ok: false; message: string };

/**
 * 紙の記録から入力されたゲームスコアを確かめる。審判画面の入力では起こらない並び
 * (勝敗が決まったあとのゲーム、終わっていないゲーム)を、運営に分かる言葉で返す。
 */
export function checkEnteredResult(games: GameScore[], config: ScoringConfig): EnteredResult {
	if (games.length === 0) return { ok: false, message: 'ゲームのスコアを入力してください' };
	if (games.length > config.maxGames) {
		return { ok: false, message: `ゲームは ${config.maxGames} つまでです` };
	}
	const gamesWon = { A: 0, B: 0 };
	const gameStates: GameState[] = [];
	for (const [index, score] of games.entries()) {
		const gameNo = index + 1;
		if (!Number.isInteger(score.A) || !Number.isInteger(score.B)) {
			return { ok: false, message: `第${gameNo}ゲームのスコアを整数で入力してください` };
		}
		if (isMatchWon(gamesWon, 'A', config) || isMatchWon(gamesWon, 'B', config)) {
			return {
				ok: false,
				message: `第${gameNo - 1}ゲームで勝敗が決まっています。第${gameNo}ゲームは入力しないでください`
			};
		}
		const winnerSide = completedGameWinner(score, config);
		if (!winnerSide) {
			return {
				ok: false,
				message: `第${gameNo}ゲームの ${score.A}-${score.B} は、終わったゲームのスコアになっていません(${config.pointsToWin}点制)`
			};
		}
		gamesWon[winnerSide] += 1;
		const reachedInterval = Math.max(score.A, score.B) >= config.midGameIntervalPoint;
		const isFinalGame = gameNo === config.maxGames;
		gameStates.push({
			gameNo,
			score: { A: score.A, B: score.B },
			winnerSide,
			midGameIntervalTaken: reachedInterval,
			changeEndsRequired: isFinalGame && reachedInterval,
			changeEndsCompleted: isFinalGame && reachedInterval
		});
	}
	const winnerSide = isMatchWon(gamesWon, 'A', config)
		? 'A'
		: isMatchWon(gamesWon, 'B', config)
			? 'B'
			: null;
	if (!winnerSide) {
		return {
			ok: false,
			message: `勝敗が決まっていません(${config.gamesToWin}ゲーム先取)。残りのゲームも入力してください`
		};
	}
	return { ok: true, games: gameStates, gamesWon, winnerSide };
}
