import { form, requested } from '$app/server';
import { getFinalsData } from '../finals/finals.remote';
import { getGroupRealtimeData } from '../groups/[groupCode]/group.remote';
import { getTieAdminPage } from '../ties/[tieId]/tie.remote';
import { getTiesData } from '../ties/ties.remote';
import { error } from '@sveltejs/kit';
import { requireAdmin } from '#lib/server/auth/access.ts';
import { persistUpdateTie } from '#lib/server/services/updateTieForm.ts';
import { updateTieFormFields } from '#lib/domain/tieFormSchema.ts';
import * as v from 'valibot';
import { errorMessage } from '#lib/utils/errorMessage.ts';

const updateTieSchema = v.object({
	id: v.pipe(v.string(), v.trim(), v.nonEmpty()),
	...updateTieFormFields
});

export const updateTie = form(updateTieSchema, async (values) => {
	requireAdmin();
	try {
		await persistUpdateTie({ ...values, now: new Date().toISOString() });
	} catch (caught) {
		error(400, errorMessage(caught, '対戦情報の保存に失敗しました'));
	}
	// 編集欄は対戦の画面・対戦一覧・予選・決勝の画面にある。画面が頼んだデータだけを、この応答に載せて返す
	await Promise.all([
		requested(getTieAdminPage, 1).refreshAll(),
		requested(getTiesData, 1).refreshAll(),
		requested(getGroupRealtimeData, 1).refreshAll(),
		requested(getFinalsData, 1).refreshAll()
	]);
	return { message: '対戦情報を保存しました', success: true };
});
