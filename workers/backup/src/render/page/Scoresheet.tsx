import type { FC } from 'hono/jsx';
import { TERMINAL_MATCH_STATUSES } from '../../../../../src/lib/domain/matchStatus';
import type { BackupState } from '../../types';
import {
	BLOCK_COLUMNS,
	basePlayers,
	buildBlocks,
	formatDateJst,
	gameScoreLabel,
	type RenderBlock
} from '../scoresheetBlocks';
import type { ScoresheetView, SheetPlayer } from '../view';

const BLANK_NAME = '________________';

const ScoreBlock: FC<{ players: SheetPlayer[]; block: RenderBlock }> = ({ players, block }) => (
	<>
		<div class="ss-block-title">{block.title}</div>
		<table class="ss-block sheet-grid">
			<tbody>
				{players.map((player) => (
					<tr>
						<td class="ss-name">{player.name || BLANK_NAME}</td>
						<td class="ss-sr">{block.srMarks.get(player.id) ?? ''}</td>
						{Array.from({ length: BLOCK_COLUMNS }, (_, index) => {
							const column = block.columns[index];
							return (
								<td class={column?.serviceOver ? 'cell service-over' : 'cell'}>
									{column?.values.get(player.id) ?? ''}
								</td>
							);
						})}
					</tr>
				))}
			</tbody>
		</table>
	</>
);

const LabeledRows: FC<{ rows: [label: string, value: string][] }> = ({ rows }) => (
	<table>
		<tbody>
			{rows.map(([label, value]) => (
				<tr>
					<td class="label">{label}</td>
					<td>{value}</td>
				</tr>
			))}
		</tbody>
	</table>
);

/** 1 試合ぶんの紙スコアシート(A4 1 枚) */
export const Scoresheet: FC<{ sv: ScoresheetView; state: BackupState }> = ({ sv, state }) => {
	const players = basePlayers(sv);
	const dateSource =
		sv.matchView?.match.actual_start_at ??
		sv.matchView?.match.scheduled_start_at ??
		state.generatedAt;
	const blocks = buildBlocks(sv, state);
	const isFinished = sv.matchView
		? (TERMINAL_MATCH_STATUSES as readonly string[]).includes(sv.matchView.match.status)
		: false;

	return (
		<section class="scoresheet">
			<h2 class="ss-title">バドミントン・ダブルス用スコアシート</h2>
			<div class="ss-subtitle">
				{sv.tieLabel} / {sv.rubberCode}
				{sv.matchNo ? ` / 試合番号 ${sv.matchNo}` : ''}
			</div>

			<div class="ss-top">
				<div class="ss-panel">
					<LabeledRows
						rows={[
							['試合番号', String(sv.matchNo ?? '________')],
							['種目', sv.rubberCode],
							['コート', sv.courtName ?? '________'],
							['日付', formatDateJst(dateSource)],
							['団体戦', sv.tieLabel],
							['ラウンド', sv.roundLabel ?? '________']
						]}
					/>
				</div>

				<div class="ss-panel">
					<div class="ss-versus">
						<table>
							<tbody>
								<tr>
									<td class="label">左側ペア</td>
									<td class="name">{sv.namesA[0] || BLANK_NAME}</td>
									<td>：</td>
									<td class="name">{sv.namesB[0] || BLANK_NAME}</td>
									<td class="label">右側ペア</td>
								</tr>
								<tr>
									<td></td>
									<td class="name">{sv.namesA[1] || BLANK_NAME}</td>
									<td>：</td>
									<td class="name">{sv.namesB[1] || BLANK_NAME}</td>
									<td></td>
								</tr>
								<tr>
									<td class="label">所属</td>
									<td>{sv.teamAName || BLANK_NAME}</td>
									<td>：</td>
									<td>{sv.teamBName || BLANK_NAME}</td>
									<td class="label"></td>
								</tr>
								<tr>
									<td class="label">開始サイド</td>
									<td colspan={3}>左側ペア □ 左 □ 右 / 右側ペア □ 左 □ 右</td>
									<td></td>
								</tr>
							</tbody>
						</table>
					</div>
					<LabeledRows
						rows={[0, 1, 2].map((i) => [
							`第${i + 1}ゲーム`,
							gameScoreLabel(sv.gameScores[i] ?? null)
						])}
					/>
				</div>

				<div class="ss-panel">
					<LabeledRows
						rows={[
							['主審', BLANK_NAME],
							['サービスジャッジ', BLANK_NAME],
							['開始', sv.startAtJst ?? '________'],
							['終了', '________'],
							['試合時間', '______ 分'],
							['シャトル数', '______']
						]}
					/>
				</div>
			</div>

			<p class="ss-note">
				得点は「ラリーに勝った側」ではなく、「次にサービスする選手の行」に記録する。S/R欄は各ゲーム開始時の初期サーバー
				/ 初期レシーバーを示す。
			</p>

			{blocks.map((block) => (
				<ScoreBlock players={players} block={block} />
			))}

			<div class="ss-footer">
				<h3>備考</h3>
				<div class="ss-remarks-line"></div>
				<div class="ss-remarks-line"></div>
				<div class="ss-remarks-line"></div>
				<div class="ss-signatures">
					<div>
						主審署名 <span class="line"></span>
					</div>
					<div>
						レフェリー署名 <span class="line"></span>
					</div>
					<div>
						結果確認 <span class="line"></span>
					</div>
				</div>
			</div>

			{isFinished && <p class="ss-note">この試合は終了済みです。</p>}
		</section>
	);
};
