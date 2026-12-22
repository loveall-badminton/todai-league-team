import { displayAccountId, type AuthUserWithAccountId } from '#lib/server/auth/accountIds.ts';
import { getCachedAppSettings } from '#lib/server/services/tokyoLeagueSetupService.ts';
import type { LayoutServerLoad } from './$types';

const userRole = (user: App.Locals['user']) => {
	if (user && 'role' in user && typeof user.role === 'string') return user.role;
	return 'participant';
};

export const load: LayoutServerLoad = async ({ locals, setHeaders }) => {
	setHeaders({
		'cache-control': 'private, no-cache'
	});

	return {
		user: locals.user
			? {
					id: locals.user.id,
					name: locals.user.name,
					accountId: displayAccountId(locals.user as AuthUserWithAccountId),
					role: userRole(locals.user)
				}
			: null,
		authProfile: locals.authProfile ?? null,
		tournamentDate: (await getCachedAppSettings()).tournamentDate
	};
};
