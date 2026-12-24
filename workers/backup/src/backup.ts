import { renderPdfFromHtml } from './pdf';
import { renderScoresCsv } from './render/csv';
import { renderEmergencyHtml } from './render/html';
import { renderEmergencyMarkdown } from './render/markdown';
import { renderEventLogNdjson } from './render/ndjson';
import { buildEmergencyView, toSafeTimestamp } from './render/view';
import { collectSnapshot } from './snapshot';
import type { Env } from './types';

export const BACKUP_FILES = [
	'emergency.html',
	'emergency.pdf',
	'emergency.md',
	'state.json',
	'event-log.ndjson',
	'scores.csv'
] as const;

/** D1 が落ちていても download 側が対象大会を特定できるようにするポインタ */
export const CURRENT_TOURNAMENT_KEY = 'backups/current-tournament.txt';

export function latestPrefix(tournamentId: string): string {
	return `backups/${tournamentId}/latest`;
}

export function snapshotsPrefix(tournamentId: string): string {
	return `backups/${tournamentId}/snapshots`;
}

function putText(env: Env, key: string, body: string, contentType: string): Promise<R2Object> {
	return env.BACKUP_BUCKET.put(key, body, {
		httpMetadata: { contentType }
	});
}

/**
 * R2 に残す履歴の数。古いものから消す。手元の控えは本部PCの取得スクリプトが別に持つ
 * (scripts/fetch-backup.sh)ので、ここは直近の分だけでよい。
 */
export const SNAPSHOTS_TO_KEEP = 100;

async function pruneSnapshots(env: Env, tournamentId: string): Promise<void> {
	const prefix = `${snapshotsPrefix(tournamentId)}/`;
	const dirs: string[] = [];
	let cursor: string | undefined;
	do {
		const listed = await env.BACKUP_BUCKET.list({ prefix, delimiter: '/', cursor });
		dirs.push(...listed.delimitedPrefixes);
		cursor = listed.truncated ? listed.cursor : undefined;
	} while (cursor);
	// 名前は JST のタイムスタンプなので、文字列の順が時刻の順
	const stale = dirs.sort().slice(0, Math.max(0, dirs.length - SNAPSHOTS_TO_KEEP));
	for (const dir of stale) {
		const objects = await env.BACKUP_BUCKET.list({ prefix: dir });
		if (objects.objects.length > 0) {
			await env.BACKUP_BUCKET.delete(objects.objects.map((object) => object.key));
		}
	}
}

export interface BackupResult {
	generatedAt: string;
	tournamentId: string;
	lastEventId: number;
	snapshotPath: string;
	pdfGenerated: boolean;
}

export async function generateEmergencyBackup(
	env: Env,
	options: { withPdf: boolean }
): Promise<BackupResult> {
	const snapshot = await collectSnapshot(env.DB, env.TOURNAMENT_ID || undefined);
	const view = buildEmergencyView(snapshot);

	const html = renderEmergencyHtml(view);
	const md = renderEmergencyMarkdown(view);
	const json = JSON.stringify(snapshot, null, 2);
	const csv = renderScoresCsv(view);
	const ndjson = renderEventLogNdjson(snapshot.recentEvents);

	const timestamp = toSafeTimestamp(snapshot.generatedAt);
	const base = `${snapshotsPrefix(snapshot.tournamentId)}/${timestamp}`;
	const latest = latestPrefix(snapshot.tournamentId);

	await Promise.all([
		putText(env, `${base}/emergency.html`, html, 'text/html; charset=utf-8'),
		putText(env, `${base}/emergency.md`, md, 'text/markdown; charset=utf-8'),
		putText(env, `${base}/state.json`, json, 'application/json; charset=utf-8'),
		putText(env, `${base}/scores.csv`, csv, 'text/csv; charset=utf-8'),
		putText(env, `${base}/event-log.ndjson`, ndjson, 'application/x-ndjson; charset=utf-8'),

		putText(env, `${latest}/emergency.html`, html, 'text/html; charset=utf-8'),
		putText(env, `${latest}/emergency.md`, md, 'text/markdown; charset=utf-8'),
		putText(env, `${latest}/state.json`, json, 'application/json; charset=utf-8'),
		putText(env, `${latest}/scores.csv`, csv, 'text/csv; charset=utf-8'),
		putText(env, `${latest}/event-log.ndjson`, ndjson, 'application/x-ndjson; charset=utf-8'),

		putText(env, CURRENT_TOURNAMENT_KEY, snapshot.tournamentId, 'text/plain; charset=utf-8')
	]);

	// PDF は補助ファイル。失敗してもバックアップ全体は成功扱いにする。
	let pdfGenerated = false;
	if (options.withPdf) {
		try {
			const pdf = await renderPdfFromHtml(env, html);
			await Promise.all([
				env.BACKUP_BUCKET.put(`${base}/emergency.pdf`, pdf, {
					httpMetadata: { contentType: 'application/pdf' }
				}),
				env.BACKUP_BUCKET.put(`${latest}/emergency.pdf`, pdf, {
					httpMetadata: { contentType: 'application/pdf' }
				})
			]);
			pdfGenerated = true;
		} catch (error) {
			console.error('PDF generation failed', error);
		}
	}
	// 前に作った PDF が latest/ に残ると、HTML より古い内容を印刷してしまう
	if (!pdfGenerated) await env.BACKUP_BUCKET.delete(`${latest}/emergency.pdf`);

	const manifest = JSON.stringify(
		{
			generatedAt: snapshot.generatedAt,
			tournamentId: snapshot.tournamentId,
			tournamentName: snapshot.tournamentName,
			lastEventId: snapshot.lastEventId,
			pdfGenerated,
			files: BACKUP_FILES.filter((file) => pdfGenerated || file !== 'emergency.pdf')
		},
		null,
		2
	);
	await Promise.all([
		putText(env, `${latest}/manifest.json`, manifest, 'application/json; charset=utf-8'),
		putText(env, `${base}/manifest.json`, manifest, 'application/json; charset=utf-8')
	]);

	await pruneSnapshots(env, snapshot.tournamentId);

	return {
		generatedAt: snapshot.generatedAt,
		tournamentId: snapshot.tournamentId,
		lastEventId: snapshot.lastEventId,
		snapshotPath: base,
		pdfGenerated
	};
}
