import { requireAdmin } from '#lib/server/auth/access.ts';
import { getCachedAppSettings } from '#lib/server/services/tokyoLeagueSetupService.ts';
import { listScoringRules, listTeams } from '#lib/server/repositories/tokyoLeagueRepository.ts';

export async function adminPageLoad() {
	requireAdmin();
	await getCachedAppSettings();
}

export async function adminPageLoadWithDefaults() {
	requireAdmin();
	const settings = await getCachedAppSettings();
	const [teams, scoringRules] = await Promise.all([listTeams(), listScoringRules()]);
	return { teams, scoringRules, settings };
}
