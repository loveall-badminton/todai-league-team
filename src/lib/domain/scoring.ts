import {
	DEFAULT_BWF_SCORING_CONFIG,
	type GameScore,
	type GameState,
	type MatchDiscipline,
	type MatchPlayer,
	type MatchState,
	type MatchStatus,
	type ScoringConfig,
	type ScoreEventInput,
	type ServiceState,
	type Side,
	type TerminalReason
} from './types';
import {
	applyDoublesServiceAfterRally,
	applySinglesServiceAfterRally,
	createInitialDoublesServiceState,
	createInitialSinglesServiceState,
	otherSide,
	scoreOfSide
} from './service';
import {
	ACTIVE_MATCH_STATUSES,
	CONFIRMABLE_MATCH_STATUSES,
	PAPER_RESULT_MATCH_STATUSES
} from './matchStatus';

export {
	applyDoublesServiceAfterRally,
	createInitialDoublesServiceState,
	otherSide
} from './service';

export function createInitialMatchState(params: {
	matchId: string;
	tournamentId: string;
	courtId: string | null;
	discipline: MatchDiscipline;
	now: string;
	scoring?: ScoringConfig;
}): MatchState {
	const { matchId, tournamentId, courtId, discipline, now } = params;

	return {
		schemaVersion: 1,
		matchId,
		tournamentId,
		courtId,
		discipline,
		status: 'scheduled',
		scoring: params.scoring ?? DEFAULT_BWF_SCORING_CONFIG,
		currentGameNo: 1,
		games: [createEmptyGame(1)],
		gamesWon: { A: 0, B: 0 },
		winnerSide: null,
		terminalReason: null,
		service: null,
		lastSeqNo: 0,
		createdAt: now,
		updatedAt: now
	};
}

export function getCurrentGame(state: MatchState): GameState {
	const game = state.games.find((item) => item.gameNo === state.currentGameNo);
	if (!game) throw new Error(`Current game not found: ${state.currentGameNo}`);
	return game;
}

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

export function applyScoreEvent(params: {
	state: MatchState;
	input: ScoreEventInput;
	players: MatchPlayer[];
	now: string;
}): MatchState {
	const { state, input, players, now } = params;
	if (input.observedSeqNo !== state.lastSeqNo) {
		throw new Error(`Observed seqNo ${input.observedSeqNo} does not match ${state.lastSeqNo}`);
	}

	if (state.status === 'confirmed' && input.type !== 'match_unconfirmed') {
		throw new Error('承認済みの試合は変更できません。運営が承認を解除してください。');
	}

	return withSeq(applyEvent(state, input, players), now);
}

/**
 * イベント種別ごとの状態遷移。遷移元ステータスの検証は各ハンドラ先頭の
 * assertStatusIn に集約し、seqNo/updatedAt の更新は呼び出し側(withSeq)が担う。
 */
function applyEvent(state: MatchState, input: ScoreEventInput, players: MatchPlayer[]): MatchState {
	switch (input.type) {
		case 'match_started':
			return startMatch(state, players, input.initialServerPlayerId, input.initialReceiverPlayerId);
		case 'game_started':
			return startGame(
				state,
				players,
				input.gameNo,
				input.initialServerPlayerId,
				input.initialReceiverPlayerId
			);
		case 'rally_won':
			return applyRallyWon(state, players, input.side);
		case 'undo':
			if (!input.restoreState) throw new Error('Undo restore state is required');
			return { ...input.restoreState, lastSeqNo: state.lastSeqNo };
		case 'correction':
			return applyCorrection(state, input.gameNo, input.score, input.gamesWon, input.service);
		case 'let_called':
			assertStatusIn(state, ['playing'], 'Let can be recorded only while playing');
			return state;
		case 'match_suspended':
			assertStatusIn(
				state,
				['playing', 'interval'],
				'Match can be suspended only while playing or during interval'
			);
			return { ...state, status: 'suspended', suspendedFromStatus: state.status };
		case 'match_resumed':
			assertStatusIn(state, ['suspended'], 'Match can be resumed only from suspended');
			// インターバル中に中断したなら、インターバルに戻す(次のゲームは game_started で始める)
			return {
				...state,
				status: state.suspendedFromStatus ?? 'playing',
				suspendedFromStatus: null
			};
		case 'side_forfeited':
			assertStatusIn(
				state,
				['scheduled', ...ACTIVE_MATCH_STATUSES],
				'不戦敗を記録できるのは試合開始前または進行中のみです'
			);
			return terminateWithWinner(state, otherSide(input.side), 'forfeited', 'forfeit');
		case 'side_retired':
			assertStatusIn(state, ACTIVE_MATCH_STATUSES, '棄権を記録できるのは試合進行中のみです');
			return terminateWithWinner(state, otherSide(input.side), 'retired', 'retirement');
		case 'match_confirmed':
			assertStatusIn(state, CONFIRMABLE_MATCH_STATUSES, 'Only terminal matches can be confirmed');
			return { ...state, status: 'confirmed', confirmedFromStatus: state.status };
		case 'match_unconfirmed':
			assertStatusIn(state, ['confirmed'], 'Only confirmed matches can be unconfirmed');
			return {
				...state,
				status: state.confirmedFromStatus ?? 'finished',
				confirmedFromStatus: null
			};
		case 'result_entered':
			return applyResultEntered(state, input.games);
	}
}

/**
 * 運営による試合の打ち切り(スコアイベントを経由しない管理操作)。
 * 種目打ち切り時のスナップショット更新に使う。
 */
export function applyMatchCancellation(state: MatchState, now: string): MatchState {
	return withSeq({ ...state, status: 'cancelled', service: null }, now);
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

/**
 * 紙で続けた試合の結果を入れて、試合を終わらせる。それまでのシステム上の経過(途中のゲームを
 * 含む)は、紙の記録で置き換える。取り消せば入力前の状態に戻る(undo.ts)。
 */
function applyResultEntered(state: MatchState, games: GameScore[]): MatchState {
	assertStatusIn(
		state,
		PAPER_RESULT_MATCH_STATUSES,
		'結果を入力できるのは、終わっていない試合だけです'
	);
	const result = checkEnteredResult(games, state.scoring);
	if (!result.ok) throw new Error(result.message);
	return {
		...state,
		status: 'finished',
		currentGameNo: result.games.length,
		games: result.games,
		gamesWon: result.gamesWon,
		winnerSide: result.winnerSide,
		terminalReason: 'normal',
		service: null,
		suspendedFromStatus: null
	};
}

function assertStatusIn(state: MatchState, allowed: readonly MatchStatus[], message: string): void {
	if (!allowed.includes(state.status)) throw new Error(message);
}

function terminateWithWinner(
	state: MatchState,
	winnerSide: Side,
	status: MatchStatus,
	terminalReason: TerminalReason
): MatchState {
	return { ...state, status, winnerSide, terminalReason, service: null };
}

function createEmptyGame(gameNo: number): GameState {
	return {
		gameNo,
		score: { A: 0, B: 0 },
		winnerSide: null,
		midGameIntervalTaken: false,
		changeEndsRequired: false,
		changeEndsCompleted: false
	};
}

function isDoubles(discipline: MatchDiscipline): boolean {
	return discipline === 'MD' || discipline === 'WD' || discipline === 'XD';
}

function withSeq(state: MatchState, now: string): MatchState {
	return {
		...state,
		lastSeqNo: state.lastSeqNo + 1,
		updatedAt: now
	};
}

function startMatch(
	state: MatchState,
	players: MatchPlayer[],
	initialServerPlayerId: string,
	initialReceiverPlayerId: string
): MatchState {
	assertStatusIn(state, ['scheduled'], 'Match can be started only from scheduled');
	return {
		...state,
		status: 'playing',
		service: createService(
			state.discipline,
			players,
			initialServerPlayerId,
			initialReceiverPlayerId
		)
	};
}

function startGame(
	state: MatchState,
	players: MatchPlayer[],
	gameNo: number,
	initialServerPlayerId: string,
	initialReceiverPlayerId: string
): MatchState {
	assertStatusIn(state, ['interval'], 'Game can be started only from interval');
	if (gameNo !== state.currentGameNo) throw new Error('Game number does not match current game');
	// 次のゲームは、前のゲームに勝った側がサーブする(BWF 競技規則 10.1)
	const previousWinner = state.games.find((game) => game.gameNo === gameNo - 1)?.winnerSide;
	const serverSide = players.find((player) => player.id === initialServerPlayerId)?.side;
	if (previousWinner && serverSide !== previousWinner) {
		throw new Error('次のゲームは、前のゲームに勝った側がサーブします');
	}
	return {
		...state,
		status: 'playing',
		service: createService(
			state.discipline,
			players,
			initialServerPlayerId,
			initialReceiverPlayerId
		)
	};
}

function createService(
	discipline: MatchDiscipline,
	players: MatchPlayer[],
	initialServerPlayerId: string,
	initialReceiverPlayerId: string
): ServiceState {
	return isDoubles(discipline)
		? createInitialDoublesServiceState({ players, initialServerPlayerId, initialReceiverPlayerId })
		: createInitialSinglesServiceState({ players, initialServerPlayerId, initialReceiverPlayerId });
}

function applyRallyWon(state: MatchState, players: MatchPlayer[], side: Side): MatchState {
	assertStatusIn(state, ['playing'], 'Rally can be recorded only while playing');

	const currentGame = getCurrentGame(state);
	const nextScore = { ...currentGame.score, [side]: currentGame.score[side] + 1 };
	const gameWon = isGameWon(nextScore, side, state.scoring);
	const midGameIntervalTaken =
		currentGame.midGameIntervalTaken ||
		nextScore.A === state.scoring.midGameIntervalPoint ||
		nextScore.B === state.scoring.midGameIntervalPoint;
	const changeEndsRequired =
		currentGame.changeEndsRequired ||
		(state.currentGameNo === state.scoring.maxGames &&
			(nextScore.A === state.scoring.midGameIntervalPoint ||
				nextScore.B === state.scoring.midGameIntervalPoint));

	const games = state.games.map((game) =>
		game.gameNo === state.currentGameNo
			? {
					...game,
					score: nextScore,
					winnerSide: gameWon ? side : null,
					midGameIntervalTaken,
					changeEndsRequired
				}
			: game
	);

	if (!gameWon) {
		return {
			...state,
			games,
			service: applyServiceAfterRally(state.service, nextScore, side, players)
		};
	}

	const gamesWon = { ...state.gamesWon, [side]: state.gamesWon[side] + 1 };
	if (isMatchWon(gamesWon, side, state.scoring)) {
		return {
			...state,
			status: 'finished',
			games,
			gamesWon,
			winnerSide: side,
			terminalReason: 'normal',
			service: null
		};
	}

	const nextGameNo = state.currentGameNo + 1;
	return {
		...state,
		status: 'interval',
		currentGameNo: nextGameNo,
		games: [...games, createEmptyGame(nextGameNo)],
		gamesWon,
		service: null
	};
}

function applyServiceAfterRally(
	service: ServiceState | null,
	scoreAfter: GameScore,
	rallyWinner: Side,
	players: MatchPlayer[]
): ServiceState | null {
	if (!service) return null;
	if (service.discipline === 'doubles') {
		return applyDoublesServiceAfterRally({ before: service, scoreAfter, rallyWinner });
	}
	return applySinglesServiceAfterRally({ before: service, scoreAfter, rallyWinner, players });
}

/**
 * 進行中のゲームのスコアを直す。直せるのは、まだ勝敗が決まっていないスコアだけ。
 * ゲームや試合の決着は rally_won で記録する(修正で決着させると、勝者やゲーム数が食い違う)。
 */
function applyCorrection(
	state: MatchState,
	gameNo: number,
	score: GameScore,
	gamesWon: { A: number; B: number } | undefined,
	service: ServiceState | null | undefined
): MatchState {
	assertStatusIn(
		state,
		['playing', 'suspended'],
		'スコアを修正できるのは、ゲームの進行中か中断中だけです'
	);
	if (score.A < 0 || score.B < 0) throw new Error('Scores must be non-negative');
	if (score.A > state.scoring.maxPoints || score.B > state.scoring.maxPoints) {
		throw new Error('Scores cannot exceed maxPoints');
	}
	if (gameNo !== state.currentGameNo) {
		throw new Error('MVP correction supports only the current game');
	}
	if (isGameWon(score, 'A', state.scoring) || isGameWon(score, 'B', state.scoring)) {
		throw new Error(
			'勝敗が決まるスコアには修正できません。最後の得点はラリーとして記録してください'
		);
	}
	if (score.A === state.scoring.maxPoints && score.B === state.scoring.maxPoints) {
		throw new Error('Both sides cannot reach maxPoints');
	}
	// 取ったゲーム数は、終わったゲームの勝者から決まる。修正で変えると食い違う
	if (gamesWon && (gamesWon.A !== state.gamesWon.A || gamesWon.B !== state.gamesWon.B)) {
		throw new Error('取ったゲーム数は修正できません');
	}

	const reachedInterval =
		score.A >= state.scoring.midGameIntervalPoint || score.B >= state.scoring.midGameIntervalPoint;
	const isFinalGame = state.currentGameNo === state.scoring.maxGames;
	return {
		...state,
		games: state.games.map((game) =>
			game.gameNo === gameNo
				? {
						...game,
						score,
						// インターバルとファイナルゲームのエンドチェンジは、直したスコアから決め直す
						midGameIntervalTaken: reachedInterval,
						changeEndsRequired: isFinalGame && reachedInterval,
						changeEndsCompleted: isFinalGame && reachedInterval && game.changeEndsCompleted
					}
				: game
		),
		service: service === undefined ? state.service : service
	};
}
