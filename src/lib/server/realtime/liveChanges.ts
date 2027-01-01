/**
 * データを変えたあとに、ライブ画面へ「何が変わったか」を知らせる。節目の変更(試合の終了や
 * ゲームの区切り、対戦・オーダー・日程の変更)では、緊急バックアップの作り直しも頼む
 * (requestBackup)。試合中の1点ごとには頼まない。
 *
 * 変更系の remote 関数・サービスは、ここの関数を変更の種類で選んで呼ぶ。どのトピック・
 * チャンネル・範囲(scopes)に送るかは、ここだけで決める。新しい変更系を足すときは、
 * 既存の関数で足りるか見て、足りなければここに関数を足す(broadcast.ts を直接呼ばない)。
 *
 * 範囲を付けるのは、payload なしだと全クライアントが一斉に取り直すため。関係するページだけが
 * 取り直すよう、対戦・リーグ・フェーズを特定して送る。
 */
import { isTerminalMatchStatus } from '#lib/domain/matchStatus.ts';
import { requestBackup } from '#lib/server/backup/backupWorker.ts';
import { groupPhaseFor, type TiePhase } from '#lib/domain/tokyoLeague.ts';
import type { LiveTopicPayloadMap } from '#lib/realtime/channels.ts';
import type { MatchState } from '#lib/domain/types.ts';
import { getTieContextForMatch } from '#lib/server/repositories/matchRepository.ts';
import { getScheduleTieData } from '#lib/server/services/livePageService.ts';
import { notifyLiveBoard, notifyScoreChange, notifyTie } from './broadcast';

type GroupCode = 'A' | 'B';

const FINAL_PHASES = ['semifinal', 'fifth_place', 'third_place', 'final'] as const;

export type ScoreChange =
	| LiveTopicPayloadMap['score']
	| {
			state: MatchState;
			event: { type: 'cutoff' | 'winner_confirmed' | 'winner_unconfirmed' };
	  };

/**
 * 試合の得点・状態が変わった(得点、取り消し、確定など)。試合が終局していれば、対戦スコアや
 * 順位も変わるので、その対戦の見出し・種目と順位表にも取り直しを促す。
 */
export async function scoreChanged(matchId: string, score: ScoreChange): Promise<void> {
	notifyScoreChange(matchId, ['score'], { score });
	// 試合中(playing)の1点ごとには作らない。ゲームの区切り(interval)、中断、開始前の変更、終局で作る
	if (score.state.status !== 'playing') requestBackup();
	if (!isTerminalMatchStatus(score.state.status)) return;

	const context = await getTieContextForMatch(matchId).catch(() => null);
	if (!context) {
		// 対戦に属さない試合(順位決定戦など)。どの対戦か分からないので全体に知らせる
		notifyLiveBoard(['schedule', 'standings']);
		return;
	}
	const scheduleTie = await getScheduleTieData(context.tieId).catch(() => null);
	notifyTie(context.tieId, ['schedule', 'standings'], {
		schedule: {
			tieIds: [context.tieId],
			phases: [context.phase],
			scopes: ['tie_header', 'rubbers'],
			...(scheduleTie ? { ties: [scheduleTie] } : {})
		},
		standings: { tieIds: [context.tieId] }
	});
}

/** 対戦の打ち切りで止まった試合。対戦側の変更は tieResultChanged で別に知らせる */
export function matchCutOff(matchId: string, state: MatchState): void {
	requestBackup();
	notifyScoreChange(matchId, ['score'], { score: { state, event: { type: 'cutoff' } } });
}

/** 対戦を開始した・開始を取り消した。開始でオーダーが公開されるので lineups も含める */
export function tieStarted(tieId: string): void {
	requestBackup();
	notifyTie(tieId, ['score', 'schedule'], {
		schedule: { tieIds: [tieId], scopes: ['tie_header', 'rubbers', 'lineups'] }
	});
}

/** 対戦の結果・存在が変わった(確定、打ち切り、削除)。順位と決勝トーナメントにも響く */
export function tieResultChanged(tieId: string): void {
	requestBackup();
	notifyTie(tieId, ['standings', 'schedule', 'finals'], {
		standings: { tieIds: [tieId] },
		schedule: { tieIds: [tieId], scopes: ['tie_header'] },
		finals: { tieIds: [tieId] }
	});
}

/**
 * 対戦の予定やオーダーが変わった(オーダー提出・ロック、日時・会場・提出期限・審判の変更)。
 * 提出期限はオーダー入力ページにも出るので lineups を含める。
 */
export function tieDetailsChanged(tieId: string): void {
	requestBackup();
	notifyTie(tieId, ['schedule'], {
		schedule: { tieIds: [tieId], scopes: ['tie_header', 'lineups'] }
	});
}

/** 対戦を作った */
export function tieCreated(tieId: string, phase: TiePhase): void {
	requestBackup();
	notifyLiveBoard(['schedule'], { schedule: { tieIds: [tieId], phases: [phase] } });
}

/** 対戦の並び順を変えた。リーグの画面から並べ替えたときはそのフェーズだけに絞る */
export function tieOrderChanged(tieIds: string[], groupCode?: GroupCode): void {
	requestBackup();
	notifyLiveBoard(['schedule'], {
		schedule: groupCode ? { tieIds, phases: [groupPhaseFor(groupCode)] } : { tieIds }
	});
}

/** リーグの総当たり対戦を作った */
export function groupTiesGenerated(groupCode: GroupCode): void {
	requestBackup();
	notifyLiveBoard(['standings', 'schedule'], {
		standings: { groupCodes: [groupCode] },
		schedule: { phases: [groupPhaseFor(groupCode)] }
	});
}

/** リーグの順位が変わった(手動順位) */
export function standingsChanged(groupCode: GroupCode): void {
	requestBackup();
	notifyLiveBoard(['standings'], { standings: { groupCodes: [groupCode] } });
}

/** 順位決定戦を作った */
export function tiebreakerCreated(groupCode: GroupCode): void {
	requestBackup();
	notifyLiveBoard(['standings', 'schedule'], {
		standings: { groupCodes: [groupCode] },
		schedule: { phases: ['ranking_tiebreaker'] }
	});
}

/** 順位決定戦の結果を順位に取り込んだ */
export function tiebreakerResultSynced(groupCode: GroupCode): void {
	requestBackup();
	notifyLiveBoard(['standings', 'score'], { standings: { groupCodes: [groupCode] } });
}

/**
 * チームや選手が変わった(名前・略称・リーグ・状態の変更、削除、CSV の取り込み、チームの並び順)。
 * 名前は日程・順位・対戦の詳細のどこにも出るので、全体に取り直しを促す
 */
export function teamsChanged(): void {
	requestBackup();
	notifyLiveBoard();
}

/** 大会の設定や得点ルールが変わった。大会名や何点で勝つかはどの画面にも響く */
export function settingsChanged(): void {
	requestBackup();
	notifyLiveBoard();
}

/** 決勝トーナメントの対戦を作った(準決勝、5位決定戦、決勝・3位決定戦) */
export function finalsGenerated(): void {
	requestBackup();
	notifyLiveBoard(['finals', 'schedule'], {
		finals: { phases: [...FINAL_PHASES] },
		schedule: { phases: [...FINAL_PHASES] }
	});
}
