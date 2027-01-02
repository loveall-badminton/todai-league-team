import { command, getRequestEvent, query, requested } from '$app/server';
import { requireAdmin } from '#lib/server/auth/access.ts';
import * as liveChanges from '#lib/server/realtime/liveChanges.ts';
import { deleteTie as deleteTieRepo } from '#lib/server/repositories/tokyoLeagueRepository.ts';
import {
	getMatchState,
	updateMatchResultVerification
} from '#lib/server/repositories/matchRepository.ts';
import {
	lockLineup as lockLineupService,
	unlockLineup as unlockLineupService
} from '#lib/server/services/lineupService.ts';
import {
	confirmTie as confirmTieService,
	startTie as startTieService,
	unstartTie as unstartTieService
} from '#lib/server/services/tieOperationService.ts';
import { cutoffTie as cutoffTieService } from '#lib/server/services/tieCancellationService.ts';
import { error } from '@sveltejs/kit';
import { applyMatchActionWithRealtime } from '#lib/server/services/matchRealtimeActionService.ts';
import * as v from 'valibot';
import { getTieAdminPageData } from './tiePageData';
import { getMatchWithPlayers } from '#lib/server/repositories/matchRepository.ts';
import { errorMessage } from '#lib/utils/errorMessage.ts';
import {
	isMatchActionConflictError,
	MATCH_ACTION_CONFLICT_MESSAGE,
	matchActionErrorText
} from '#lib/server/services/matchActionConflict.ts';

// header / lineups / liveRubbers を1リクエストで返す(3クエリに分けると
// 初期表示・全体 refresh のたびに Workers リクエストが3倍になるため)
export const getTieAdminPage = query(v.string(), async (tieId) => {
	requireAdmin();
	return getTieAdminPageData(tieId);
});

export const startTie = command(async () => {
	const tieId = requireAdminTieId();
	await runAdminMutation(() => startTieService(tieId), liveChanges.tieStarted);
});

export const unstartTie = command(async () => {
	const tieId = requireAdminTieId();
	await runAdminMutation(() => unstartTieService(tieId), liveChanges.tieStarted);
});

export const confirmTie = command(async () => {
	const tieId = requireAdminTieId();
	await confirmTieService(tieId);
	liveChanges.tieResultChanged(tieId);
	void getTieAdminPage(tieId).refresh();
});

export const cutoffTie = command(async () => {
	const tieId = requireAdminTieId();
	const { affectedMatchIds } = await runAdminMutation(
		() => cutoffTieService(tieId),
		liveChanges.tieResultChanged
	);

	await Promise.all(
		affectedMatchIds.map(async (matchId) =>
			liveChanges.matchCutOff(matchId, await getMatchState(matchId))
		)
	);
});

export const lockLineup = command(v.object({ teamId: v.string() }), async ({ teamId }) => {
	const tieId = requireAdminTieId();
	await runAdminMutation(() => lockLineupService({ tieId, teamId }), liveChanges.tieDetailsChanged);
});

export const unlockLineup = command(v.object({ teamId: v.string() }), async ({ teamId }) => {
	const tieId = requireAdminTieId();
	await runAdminMutation(
		() => unlockLineupService({ tieId, teamId }),
		liveChanges.tieDetailsChanged
	);
});

export const deleteTie = command(
	v.object({ force: v.optional(v.boolean()) }),
	async ({ force }) => {
		const tieId = requireAdminTieId();
		await deleteTieRepo(tieId, { force: force ?? false });
		liveChanges.tieResultChanged(tieId);
	}
);

export const confirmMatch = command(v.object({ matchId: v.string() }), async ({ matchId }) => {
	const admin = requireAdmin();
	const match = await getMatchWithPlayers(matchId);
	if (!match) error(404, 'Match not found');
	const verificationReady =
		!!match.match.refereeName?.trim() &&
		!!match.match.winnerConfirmedAt &&
		!!match.match.winnerConfirmedBySide;
	if (!verificationReady) {
		error(400, '試合確定には審判名、勝者確認、運営承認の3点が必要です');
	}
	await applyLifecycleMatchAction(matchId, 'match_confirmed', admin);
	await refreshRequestedTieAdminPage();
});

export const unconfirmMatch = command(v.object({ matchId: v.string() }), async ({ matchId }) => {
	const admin = requireAdmin();
	await applyLifecycleMatchAction(matchId, 'match_unconfirmed', admin);
	await refreshRequestedTieAdminPage();
});

const PaperResultSchema = v.object({
	matchId: v.string(),
	refereeName: v.pipe(v.string(), v.trim(), v.minLength(1, '審判名を入力してください')),
	games: v.pipe(
		v.array(v.object({ A: v.pipe(v.number(), v.integer()), B: v.pipe(v.number(), v.integer()) })),
		v.minLength(1, 'ゲームのスコアを入力してください'),
		v.maxLength(5)
	)
});

/**
 * 紙で続けた試合の結果(各ゲームのスコア)を入力する。システムが止まっていた間に紙のスコアシートで
 * 終えた試合を、復旧後に戻すためのもの。得点と同じ経路(score_events)で記録するので、対戦の
 * スコアや順位も通常どおり更新される。
 *
 * 紙のスコアシートの審判名と署名を、審判画面での審判名の入力と勝者確認の代わりにする。
 * 入力後は通常の試合と同じく、運営承認で確定する。
 */
export const enterPaperResult = command(
	PaperResultSchema,
	async ({ matchId, refereeName, games }) => {
		const admin = requireAdmin();
		const now = new Date().toISOString();
		let afterState;
		let scorePayload;
		try {
			({ afterState, scorePayload } = await applyMatchActionWithRealtime({
				matchId,
				input: {
					type: 'result_entered',
					games,
					note: '紙のスコアシートから入力',
					idempotencyKey: crypto.randomUUID(),
					observedSeqNo: await getMatchSeqNo(matchId)
				},
				actorName: admin.name,
				actorUserId: admin.id,
				now
			}));
		} catch (caught) {
			const message = errorMessage(caught, '結果を入力できませんでした');
			if (isMatchActionConflictError(message)) error(409, MATCH_ACTION_CONFLICT_MESSAGE);
			error(400, matchActionErrorText(message));
		}
		await updateMatchResultVerification(matchId, {
			refereeName,
			winnerConfirmedAt: now,
			winnerConfirmedBySide: afterState.winnerSide,
			updatedAt: now
		});
		await liveChanges.scoreChanged(matchId, scorePayload);
		await refreshRequestedTieAdminPage();
	}
);

function requireAdminTieId() {
	requireAdmin();
	return getRequestEvent().params.tieId!;
}

async function runAdminMutation<T>(action: () => Promise<T>, notify: (tieId: string) => void) {
	const tieId = requireAdminTieId();
	try {
		const result = await action();
		notify(tieId);
		// 変わった画面のデータをこの応答に載せて返す(画面が読み直す往復を省く)
		void getTieAdminPage(tieId).refresh();
		return result;
	} catch (caught) {
		error(400, errorMessage(caught, '操作に失敗しました'));
	}
}

/**
 * 試合単位のコマンドは、どの対戦の画面から呼ばれたかを引数に持たない。画面が
 * `.updates(getTieAdminPage)` で頼んだ対戦の画面データを、この応答に載せて返す
 */
async function refreshRequestedTieAdminPage() {
	await requested(getTieAdminPage, 1).refreshAll();
}

async function applyLifecycleMatchAction(
	matchId: string,
	type: 'match_confirmed' | 'match_unconfirmed',
	actor: { id: string; name: string }
) {
	const result = await applyMatchActionWithRealtime({
		matchId,
		input: {
			type,
			idempotencyKey: crypto.randomUUID(),
			observedSeqNo: await getMatchSeqNo(matchId)
		},
		actorName: actor.name,
		actorUserId: actor.id,
		now: new Date().toISOString()
	});
	await liveChanges.scoreChanged(matchId, result.scorePayload);
}

async function getMatchSeqNo(matchId: string): Promise<number> {
	const { getMatchState } = await import('#lib/server/repositories/matchRepository.ts');
	const state = await getMatchState(matchId);
	return state.lastSeqNo;
}
