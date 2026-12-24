import { form, getRequestEvent } from '$app/server';
import { requireTeamLineupAccess } from '#lib/server/auth/access.ts';
import * as liveChanges from '#lib/server/realtime/liveChanges.ts';
import { saveLineupDraft, submitLineup } from '#lib/server/services/lineupService.ts';
import { error } from '@sveltejs/kit';
import { submitLineupSchema } from './lineup.schema';
import { errorMessage } from '#lib/utils/errorMessage.ts';

export const lineup = form(submitLineupSchema, async ({ items }) => {
	const event = getRequestEvent();
	const { params } = event;
	requireTeamLineupAccess(params.teamId!);

	try {
		await saveLineupDraft({
			tieId: params.tieId!,
			teamId: params.teamId!,
			items
		});

		const submitValidation = await submitLineup({ tieId: params.tieId!, teamId: params.teamId! });
		liveChanges.tieDetailsChanged(params.tieId!);
		return { message: 'オーダーを提出しました', warnings: submitValidation.warnings };
	} catch (err) {
		error(400, errorMessage(err, '失敗'));
	}
});
