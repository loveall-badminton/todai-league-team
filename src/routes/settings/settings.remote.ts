import { form } from '$app/server';
import { scoringConfigError } from '#lib/domain/scoring.ts';
import { requireAdmin } from '#lib/server/auth/access.ts';
import {
	updateLeagueSettings,
	updateScoringRule as updateScoringRuleRepo
} from '#lib/server/repositories/tokyoLeagueRepository.ts';
import { emptyToNull } from '#lib/utils/validation.ts';
import { error } from '@sveltejs/kit';
import { updateScoringRuleSchema, updateSettingsSchema } from './settings.schema';
import { errorMessage } from '#lib/utils/errorMessage.ts';
import { settingsChanged } from '#lib/server/realtime/liveChanges.ts';

export const updateSettings = form(
	updateSettingsSchema,
	async ({
		eventName,
		groupStageScoringRuleId,
		knockoutScoringRuleId,
		tiebreakerScoringRuleId,
		lineupRevealPolicy,
		defaultLineupDueMinutesBefore,
		tournamentDate
	}) => {
		requireAdmin();
		try {
			await updateLeagueSettings({
				eventName,
				groupStageScoringRuleId: emptyToNull(groupStageScoringRuleId),
				knockoutScoringRuleId: emptyToNull(knockoutScoringRuleId),
				tiebreakerScoringRuleId: emptyToNull(tiebreakerScoringRuleId),
				lineupRevealPolicy,
				defaultLineupDueMinutesBefore,
				tournamentDate: emptyToNull(tournamentDate),
				now: new Date().toISOString()
			});
			settingsChanged();
			return { message: '設定を保存しました。' };
		} catch (err) {
			error(400, errorMessage(err, '保存に失敗しました'));
		}
	}
);

export const updateScoringRule = form(
	updateScoringRuleSchema,
	async ({
		id,
		name,
		maxGames,
		gamesToWin,
		pointsToWin,
		winBy,
		maxPoints,
		midGameIntervalPoint
	}) => {
		requireAdmin();
		const ruleError = scoringConfigError({
			maxGames,
			gamesToWin,
			pointsToWin,
			winBy,
			maxPoints,
			midGameIntervalPoint
		});
		if (ruleError) error(400, ruleError);
		try {
			await updateScoringRuleRepo({
				id,
				name,
				maxGames,
				gamesToWin,
				pointsToWin,
				winBy,
				maxPoints,
				midGameIntervalPoint,
				now: new Date().toISOString()
			});
			settingsChanged();
			return { message: '得点ルールを保存しました。' };
		} catch (err) {
			error(400, errorMessage(err, '保存に失敗しました'));
		}
	}
);
