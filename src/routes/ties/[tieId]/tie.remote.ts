import { command, getRequestEvent, query } from '$app/server';
import { requireAdmin } from '#lib/server/auth/access.ts';
import * as liveChanges from '#lib/server/realtime/liveChanges.ts';
import { actionErrorMessage } from '#lib/server/errors.ts';
import { deleteTie as deleteTieRepo } from '#lib/server/repositories/tokyoLeagueRepository.ts';
import { getMatchState } from '#lib/server/repositories/matchRepository.ts';
import {
	lockLineup as lockLineupService,
	unlockLineup as unlockLineupService
} from '#lib/server/services/lineupService.ts';
import { getPublicRubbers } from '#lib/server/services/liveBoardService.ts';
import {
	confirmTie as confirmTieService,
	startTie as startTieService,
	unstartTie as unstartTieService
} from '#lib/server/services/tieOperationService.ts';
import { cutoffTie as cutoffTieService } from '#lib/server/services/tieCancellationService.ts';
import { error } from '@sveltejs/kit';
import { applyMatchActionWithRealtime } from '#lib/server/services/matchRealtimeActionService.ts';
import * as v from 'valibot';
import { getTieHeaderData, getTieLineupsData } from './tiePageData';
import { getMatchWithPlayers } from '#lib/server/repositories/matchRepository.ts';

// header / lineups / liveRubbers を1リクエストで返す(3クエリに分けると
// 初期表示・全体 refresh のたびに Workers リクエストが3倍になるため)
export const getTieAdminPage = query(v.string(), async (tieId) => {
	requireAdmin();
	const [header, lineups, liveRubbers] = await Promise.all([
		getTieHeaderData(tieId),
		getTieLineupsData(tieId),
		getPublicRubbers(tieId)
	]);
	return { header, lineups, liveRubbers };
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
});

export const unconfirmMatch = command(v.object({ matchId: v.string() }), async ({ matchId }) => {
	const admin = requireAdmin();
	await applyLifecycleMatchAction(matchId, 'match_unconfirmed', admin);
});

function requireAdminTieId() {
	requireAdmin();
	return getRequestEvent().params.tieId!;
}

async function runAdminMutation<T>(action: () => Promise<T>, notify: (tieId: string) => void) {
	const tieId = requireAdminTieId();
	try {
		const result = await action();
		notify(tieId);
		return result;
	} catch (caught) {
		error(400, actionErrorMessage(caught, '操作に失敗しました'));
	}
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
