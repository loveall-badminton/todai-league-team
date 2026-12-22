// 大会設定(app_settings)とスコアリングルールの読み書き。
import { getRequestDb } from '#lib/server/db/request.ts';
import { appSettings, scoringRules } from '#lib/server/db/schema.ts';
import {
	ensureDefaultSettings,
	getCachedAppSettings,
	invalidateAppSettingsCache
} from '#lib/server/services/tokyoLeagueSetupService.ts';
import { asc, eq } from 'drizzle-orm';

export type ScoringRule = typeof scoringRules.$inferSelect;

export async function getLeagueSettings() {
	return getCachedAppSettings();
}

export async function listScoringRules(): Promise<ScoringRule[]> {
	const db = getRequestDb();
	await ensureDefaultSettings();
	return db.select().from(scoringRules).orderBy(asc(scoringRules.code));
}

export async function updateLeagueSettings(input: {
	eventName: string;
	groupStageScoringRuleId: string | null;
	knockoutScoringRuleId: string | null;
	tiebreakerScoringRuleId: string | null;
	lineupRevealPolicy: 'on_tie_start' | 'manual';
	defaultLineupDueMinutesBefore: number;
	tournamentDate: string | null;
	now: string;
}) {
	const db = getRequestDb();
	await ensureDefaultSettings(input.now);
	await db
		.update(appSettings)
		.set({
			eventName: input.eventName,
			groupStageScoringRuleId: input.groupStageScoringRuleId,
			knockoutScoringRuleId: input.knockoutScoringRuleId,
			tiebreakerScoringRuleId: input.tiebreakerScoringRuleId,
			lineupRevealPolicy: input.lineupRevealPolicy,
			defaultLineupDueMinutesBefore: input.defaultLineupDueMinutesBefore,
			tournamentDate: input.tournamentDate,
			updatedAt: input.now
		})
		.where(eq(appSettings.id, 'default'));
	invalidateAppSettingsCache();
}

export async function updateScoringRule(input: {
	id: string;
	name: string;
	maxGames: number;
	gamesToWin: number;
	pointsToWin: number;
	winBy: number;
	maxPoints: number;
	midGameIntervalPoint: number;
	now: string;
}) {
	const db = getRequestDb();
	await ensureDefaultSettings(input.now);
	await db
		.update(scoringRules)
		.set({
			name: input.name,
			maxGames: input.maxGames,
			gamesToWin: input.gamesToWin,
			pointsToWin: input.pointsToWin,
			winBy: input.winBy,
			maxPoints: input.maxPoints,
			midGameIntervalPoint: input.midGameIntervalPoint,
			updatedAt: input.now
		})
		.where(eq(scoringRules.id, input.id));
}
