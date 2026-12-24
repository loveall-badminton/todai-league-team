import { requireAdmin } from '#lib/server/auth/access.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async () => {
	requireAdmin();
	return {};
};
