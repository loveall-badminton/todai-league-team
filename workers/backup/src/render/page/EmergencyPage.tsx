import type { Child, FC } from 'hono/jsx';
import { PROCEDURE_STEPS, REENTRY_STEPS } from '../steps';
import { RUBBER_ORDER, type EmergencyView, type MatchView } from '../view';
import { Scoresheet } from './Scoresheet';
import { STYLE } from './style';

const Steps: FC<{ steps: string[] }> = ({ steps }) => (
	<div class="no-break">
		<ol class="steps">
			{steps.map((step) => (
				<li>{step}</li>
			))}
		</ol>
	</div>
);

/** 見出しつきの表。行がなければ「なし」などの 1 行を出す */
const Table: FC<{
	headers: Child;
	columns: number;
	empty: string;
	rows: Child[];
	class?: string;
}> = (props) => (
	<table class={props.class}>
		<thead>
			<tr>{props.headers}</tr>
		</thead>
		<tbody>
			{props.rows.length === 0 ? (
				<tr>
					<td colspan={props.columns}>{props.empty}</td>
				</tr>
			) : (
				props.rows
			)}
		</tbody>
	</table>
);

const Headers: FC<{ labels: readonly string[] }> = ({ labels }) => (
	<>
		{labels.map((label) => (
			<th>{label}</th>
		))}
	</>
);

function matchRows(matches: MatchView[], withCourt: boolean): Child[] {
	return matches.map((mv) => (
		<tr>
			{withCourt && <td>{mv.match.court_name ?? '未割当'}</td>}
			<td>{mv.tieLabel}</td>
			<td>{mv.rubberCode}</td>
			<td>{mv.playersLabel}</td>
			<td>{mv.currentScoreLabel}</td>
			<td>
				{mv.statusLabel}
				{mv.match.current_serving_side ? ` / サーブ:${mv.match.current_serving_side}` : ''}
			</td>
		</tr>
	));
}

/** 緊急運営継続パケット(emergency.html)のページ全体 */
export const EmergencyPage: FC<{ view: EmergencyView }> = ({ view }) => {
	const { state } = view;
	const lastUpdated = state.recentEvents.at(-1)?.created_at;

	return (
		<html lang="ja">
			<head>
				<meta charset="utf-8" />
				<meta name="viewport" content="width=device-width, initial-scale=1" />
				<title>緊急運営継続パケット — {state.tournamentName}</title>
				<link rel="preconnect" href="https://fonts.googleapis.com" />
				<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="" />
				<link
					href="https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;600;700&display=swap"
					rel="stylesheet"
				/>
				<style dangerouslySetInnerHTML={{ __html: STYLE }} />
			</head>
			<body>
				<h1>緊急運営継続パケット</h1>
				<div class="critical">
					<strong>システム障害時は、この資料を正として大会運営を継続する。</strong>
					<br />
					この資料に入っているのは、最終イベント番号 <strong>{state.lastEventId}</strong>{' '}
					までの記録。紙で続けた試合は、復旧後に勝敗とゲームスコアを入力する(末尾の「復旧後の再入力手順」)。
				</div>
				<table class="meta">
					<tr>
						<td>大会名</td>
						<td>{state.tournamentName}</td>
					</tr>
					<tr>
						<td>生成時刻</td>
						<td>{view.generatedAtJst}</td>
					</tr>
					<tr>
						<td>最終イベント番号</td>
						<td>{state.lastEventId}</td>
					</tr>
					<tr>
						<td>最終更新時刻</td>
						<td>{lastUpdated ?? '-'}</td>
					</tr>
				</table>

				<h2>障害時の運営手順</h2>
				<Steps steps={PROCEDURE_STEPS} />

				<h2>コート別進行状況</h2>
				<Table
					class="no-break"
					headers={<Headers labels={['コート', '状態', '対戦', '種目', '現在スコア', '備考']} />}
					columns={6}
					empty="コート情報なし"
					rows={view.courts.map((c) => (
						<tr>
							<td>{c.courtName}</td>
							<td>{c.current?.statusLabel ?? '空き'}</td>
							<td>{c.current?.tieLabel ?? '-'}</td>
							<td>{c.current?.rubberCode ?? '-'}</td>
							<td>{c.current?.currentScoreLabel ?? '-'}</td>
							<td>{c.current?.playersLabel ?? ''}</td>
						</tr>
					))}
				/>

				<h2 class="page-break">団体戦別勝敗状況</h2>
				<Table
					headers={<Headers labels={['対戦', ...RUBBER_ORDER, '勝敗']} />}
					columns={RUBBER_ORDER.length + 2}
					empty="なし"
					rows={view.ties.map((tv) => (
						<tr>
							<td>{tv.label}</td>
							{tv.rubberCells.map((cell) => (
								<td>{cell}</td>
							))}
							<td>{tv.resultLabel}</td>
						</tr>
					))}
				/>

				<h2>オーダー表</h2>
				<Table
					class="no-break"
					headers={<Headers labels={['対戦', 'チーム', '状態', ...RUBBER_ORDER]} />}
					columns={RUBBER_ORDER.length + 3}
					empty="提出済みオーダーなし"
					rows={view.lineups.map((lv) => (
						<tr>
							<td>{lv.tieLabel}</td>
							<td>{lv.teamName}</td>
							<td>{lv.statusLabel}</td>
							{lv.pairCells.map((cell) => (
								<td>{cell}</td>
							))}
						</tr>
					))}
				/>

				<h2>実施中試合</h2>
				<Table
					class="no-break"
					headers={
						<Headers labels={['コート', '対戦', '種目', '選手', 'スコア', 'サーバー/備考']} />
					}
					columns={6}
					empty="なし"
					rows={matchRows(view.activeMatches, true)}
				/>

				<h2>未実施試合</h2>
				<Table
					class="no-break"
					headers={
						<>
							<th style="text-align:right">優先</th>
							<Headers labels={['対戦', '種目', 'コート候補', '選手']} />
						</>
					}
					columns={5}
					empty="なし"
					rows={view.pendingMatches.map((mv, i) => (
						<tr>
							<td style="text-align:right">{i + 1}</td>
							<td>{mv.tieLabel}</td>
							<td>{mv.rubberCode}</td>
							<td>{mv.match.court_name ?? '未定'}</td>
							<td>{mv.playersLabel}</td>
						</tr>
					))}
				/>

				<h2>完了済み試合</h2>
				<Table
					class="no-break"
					headers={<Headers labels={['対戦', '種目', '選手', 'スコア', '結果']} />}
					columns={5}
					empty="なし"
					rows={matchRows(view.finishedMatches, false)}
				/>

				<h2>復旧後の再入力手順</h2>
				<Steps steps={REENTRY_STEPS} />

				{view.scoresheets.map((sv) => (
					<Scoresheet sv={sv} state={state} />
				))}
			</body>
		</html>
	);
};
