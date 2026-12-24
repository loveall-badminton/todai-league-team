import { BACKUP_SECRET, BACKUP_WORKER_URL } from '$app/env/private';
import { waitUntil } from 'cloudflare:workers';

/**
 * 緊急バックアップの Worker(workers/backup)への fetch。
 * backup Worker はアプリと独立に動かすので、Service Binding ではなく BACKUP_WORKER_URL の
 * 公開エンドポイントへ token 付きで接続する。
 */
export function fetchBackupWorker(path: string, init?: RequestInit): Promise<Response> {
	if (!BACKUP_WORKER_URL) {
		throw new Error('BACKUP_WORKER_URL is not configured');
	}
	return fetch(`${BACKUP_WORKER_URL}${path}`, init);
}

/**
 * 緊急パケットを作り直すよう backup Worker に頼む。backup Worker は少し待ってまとめて作るので、
 * 続けて呼んでよい。応答は待たない。BACKUP_WORKER_URL / BACKUP_SECRET のない環境(staging、
 * 手元)では何もしない。呼ぶのは liveChanges.ts だけ。
 */
export function requestBackup(): void {
	if (!BACKUP_WORKER_URL || !BACKUP_SECRET) return;
	waitUntil(
		fetchBackupWorker('/backup-request', {
			method: 'POST',
			headers: { authorization: `Bearer ${BACKUP_SECRET}` },
			signal: AbortSignal.timeout(10_000)
		})
			.then((response) => {
				if (!response.ok) console.error('backup request failed', response.status);
			})
			.catch((error: unknown) => console.error('backup request failed', error))
	);
}
