import type { MatchPlayer, MatchState, ScoreEventInput } from '#lib/domain/types.ts';
import { buildRealtimeScorePayload } from '#lib/realtime/matchScorePayload.ts';
import { getMatchPlayers, getMatchState } from '#lib/server/repositories/matchRepository.ts';
import { applySerializedMatchAction } from '#lib/server/services/matchActionSerializedService.ts';

export type MatchActionRealtimeResult = {
	input: ScoreEventInput;
	beforeState: MatchState;
	afterState: MatchState;
	players: MatchPlayer[];
	scorePayload: ReturnType<typeof buildRealtimeScorePayload>;
};

export async function applyMatchActionWithRealtime(params: {
	matchId: string;
	input: ScoreEventInput;
	actorName?: string | null;
	actorUserId?: string | null;
	now: string;
	beforeState?: MatchState;
	players?: MatchPlayer[];
}): Promise<MatchActionRealtimeResult> {
	const beforeState = params.beforeState ?? (await getMatchState(params.matchId));
	const players = params.players ?? (await getMatchPlayers(params.matchId));
	const { afterState, input } = await applySerializedMatchAction({
		matchId: params.matchId,
		input: params.input,
		actorName: params.actorName,
		actorUserId: params.actorUserId,
		now: params.now,
		beforeState,
		players
	});

	return {
		input,
		beforeState,
		afterState,
		players,
		scorePayload: buildRealtimeScorePayload(input, beforeState, afterState)
	};
}
