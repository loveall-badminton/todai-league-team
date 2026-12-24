import type { GameState, MatchPlayer } from '../../../../src/lib/domain/scoresheet';
import {
	buildScoresheetByGame,
	buildSheetColumns,
	type EventRow as SheetEventRow,
	type GameSheet,
	type SheetColumn
} from '../../../../src/lib/domain/scoresheet';
import type { BackupState } from '../types';
import type { MatchView, ScoresheetView, SheetPlayer } from './view';

/** 紙スコアシートの得点欄。1 ブロックの列数 */
export const BLOCK_COLUMNS = 28;
/** 1 枚に必ず載せるブロック数(第1〜3ゲームと予備) */
const MIN_BLOCKS_PER_SHEET = 6;

export interface RenderColumn {
	/** 選手 ID → その列に書く得点 */
	values: Map<string, string>;
	serviceOver: boolean;
}

export interface RenderBlock {
	title: string;
	srMarks: Map<string, 'S' | 'R'>;
	columns: RenderColumn[];
}

export function gameScoreLabel(score: { a: number; b: number } | null): string {
	return score ? `${score.a} ： ${score.b}` : '____ ： ____';
}

export function formatDateJst(iso: string): string {
	return new Intl.DateTimeFormat('ja-JP', {
		timeZone: 'Asia/Tokyo',
		year: 'numeric',
		month: '2-digit',
		day: '2-digit'
	}).format(new Date(iso));
}

/** スコアシートの行に並べる選手。試合がまだなければ、オーダーの名前で空欄の行を作る */
export function basePlayers(sv: ScoresheetView): SheetPlayer[] {
	if (sv.matchView?.players.length) {
		return sv.matchView.players
			.slice()
			.sort((a, b) => a.side.localeCompare(b.side) || a.order - b.order);
	}

	return [
		{ id: `${sv.tieLabel}:${sv.rubberCode}:A1`, side: 'A', order: 1, name: sv.namesA[0] },
		{ id: `${sv.tieLabel}:${sv.rubberCode}:A2`, side: 'A', order: 2, name: sv.namesA[1] },
		{ id: `${sv.tieLabel}:${sv.rubberCode}:B1`, side: 'B', order: 1, name: sv.namesB[0] },
		{ id: `${sv.tieLabel}:${sv.rubberCode}:B2`, side: 'B', order: 2, name: sv.namesB[1] }
	];
}

function sheetDataForMatch(mv: MatchView, state: BackupState): GameSheet[] {
	const events: SheetEventRow[] = state.scoreEvents
		.filter((e) => e.match_id === mv.match.id)
		.map((e) => ({
			seqNo: e.seq_no,
			eventType: e.event_type,
			side: e.side,
			gameNo: e.game_no,
			scoreAAfter: e.score_a_after,
			scoreBAfter: e.score_b_after,
			serverPlayerIdBefore: e.server_player_id_before,
			serverPlayerIdAfter: e.server_player_id_after,
			receiverPlayerIdBefore: e.receiver_player_id_before,
			receiverPlayerIdAfter: e.receiver_player_id_after,
			targetSeqNo: e.target_seq_no
		}));
	const games: GameState[] = mv.games.map((g) => ({
		gameNo: g.gameNo,
		score: g.score,
		winnerSide: g.winnerSide,
		midGameIntervalTaken: false,
		changeEndsRequired: false,
		changeEndsCompleted: false
	}));
	const players: MatchPlayer[] = mv.players.map((p) => ({
		id: p.id,
		side: p.side,
		order: p.order === 2 ? 2 : 1,
		name: p.name
	}));

	return buildScoresheetByGame(events, games, players);
}

function chunkSheetColumns(columns: SheetColumn[]): SheetColumn[][] {
	if (columns.length === 0) return [[]];

	const chunks: SheetColumn[][] = [];
	for (let index = 0; index < columns.length; index += BLOCK_COLUMNS) {
		chunks.push(columns.slice(index, index + BLOCK_COLUMNS));
	}
	return chunks;
}

function renderColumns(source: SheetColumn[]): RenderColumn[] {
	return source.map((column) => ({
		values: new Map(
			column.cells.map((cell) => [
				cell.playerId,
				String(cell.side === 'A' ? cell.scoreA : cell.scoreB)
			])
		),
		serviceOver: column.serviceOver
	}));
}

function blocksForGame(sheet: GameSheet, gameIndex: number): RenderBlock[] {
	const columns = buildSheetColumns(sheet);
	const chunks = chunkSheetColumns(columns);
	const firstServer = sheet.serviceRuns.find((run) => !run.isPlaceholder)?.serverPlayerId;
	const firstReceiver = sheet.serviceRuns.find((run) => run.isPlaceholder)?.serverPlayerId;

	return chunks.map((chunk, blockIndex) => {
		const srMarks = new Map<string, 'S' | 'R'>();
		if (blockIndex === 0) {
			if (firstServer) srMarks.set(firstServer, 'S');
			if (firstReceiver) srMarks.set(firstReceiver, 'R');
		}

		const titleParts = [`第${gameIndex + 1}ゲーム`];
		if (blockIndex > 0) titleParts.push(`続き ${blockIndex + 1}`);
		if (blockIndex === 0 && sheet.winnerSide) {
			titleParts.push(`(${sheet.finalScoreA} - ${sheet.finalScoreB})`);
		}

		return {
			title: titleParts.join(' '),
			srMarks,
			columns: renderColumns(chunk)
		};
	});
}

function blankBlock(title: string): RenderBlock {
	return {
		title,
		srMarks: new Map(),
		columns: []
	};
}

/**
 * スコアシートの得点欄のブロック。記録済みのゲームはその得点を書き込み、
 * まだのゲームと予備は空欄にする。
 */
export function buildBlocks(sv: ScoresheetView, state: BackupState): RenderBlock[] {
	const blocks: RenderBlock[] = [];

	if (sv.matchView) {
		const sheets = sheetDataForMatch(sv.matchView, state);
		for (let gameIndex = 0; gameIndex < sheets.length; gameIndex += 1) {
			blocks.push(...blocksForGame(sheets[gameIndex], gameIndex));
		}
	}

	const usedGameTitles = new Set(
		blocks
			.map((block) => block.title.match(/^第(\d+)ゲーム/u)?.[1])
			.filter((value): value is string => value !== undefined)
	);

	for (const gameNo of [1, 2, 3]) {
		if (!usedGameTitles.has(String(gameNo))) {
			blocks.push(blankBlock(`第${gameNo}ゲーム`));
		}
	}

	while (blocks.length < MIN_BLOCKS_PER_SHEET) {
		blocks.push(blankBlock(`予備 ${blocks.length - 2}`));
	}

	return blocks;
}
