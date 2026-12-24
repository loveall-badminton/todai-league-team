import { getRequestEvent, query } from '$app/server';
import { isAdminUser } from '#lib/server/auth/access.ts';
import { listTies } from '#lib/server/repositories/tokyoLeagueRepository.ts';
import { error } from '@sveltejs/kit';
import { groupDashboardTies } from './dashboardTies';

/** 運営ホームの対戦。1回の読み出しで、要対応・進行中・これからの対戦に分ける */
export const getDashboardTies = query(async () => {
	const event = getRequestEvent();
	if (!isAdminUser(event.locals.user)) error(403, 'Admin only');
	return groupDashboardTies(await listTies());
});
