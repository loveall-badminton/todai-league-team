import { requireAdmin } from '#lib/server/auth/access.ts';
import {
	getLeagueSettings,
	listScoringRules
} from '#lib/server/repositories/tokyoLeagueRepository.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async () => {
	requireAdmin();
	const [settings, scoringRules] = await Promise.all([getLeagueSettings(), listScoringRules()]);

	return { settings, scoringRules };
};
