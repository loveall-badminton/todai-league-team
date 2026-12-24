import { BACKUP_SECRET } from '$app/env/private';
import { command } from '$app/server';
import { requireAdmin } from '#lib/server/auth/access.ts';
import { error } from '@sveltejs/kit';
import { fetchBackupWorker } from '#lib/server/backup/backupWorker.ts';
import * as v from 'valibot';
import { errorMessage } from '#lib/utils/errorMessage.ts';

const TriggerBackupResponseSchema = v.object({
	ok: v.boolean(),
	generatedAt: v.string(),
	lastEventId: v.number(),
	pdfGenerated: v.boolean()
});

export const triggerBackup = command(async () => {
	requireAdmin();

	if (!BACKUP_SECRET) {
		error(500, 'バックアップWorkerが設定されていません (BACKUP_SECRET)');
	}

	let response: Response;
	try {
		response = await fetchBackupWorker('/backup-now', {
			method: 'POST',
			headers: { authorization: `Bearer ${BACKUP_SECRET}` },
			signal: AbortSignal.timeout(60_000)
		});
	} catch (err) {
		error(502, `バックアップWorkerに接続できません: ${errorMessage(err, String(err))}`);
	}

	if (!response.ok) {
		error(502, `バックアップ生成に失敗しました (HTTP ${response.status})`);
	}

	const parsed = v.safeParse(TriggerBackupResponseSchema, await response.json());
	if (!parsed.success) {
		error(502, 'バックアップWorkerから予期しない応答を受け取りました');
	}
	return parsed.output;
});
