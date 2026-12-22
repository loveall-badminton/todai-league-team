import { requireAdmin } from '#lib/server/auth/access.ts';
import { listManagedAccounts } from '#lib/server/auth/accountManagement.ts';
import { listTeams } from '#lib/server/repositories/tokyoLeagueRepository.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async () => {
	requireAdmin();
	const [teams, accounts] = await Promise.all([listTeams(), listManagedAccounts()]);
	return { teams, accounts };
};
