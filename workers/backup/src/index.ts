import { exports } from 'cloudflare:workers';
import { Hono, type Context } from 'hono';
import { CURRENT_TOURNAMENT_KEY, latestPrefix, snapshotsPrefix } from './backup';
import type { Env } from './types';

import { SAFETY_NET_CRON, type BackupScheduler } from './scheduler';

// 入口のモジュールからは、Worker の入口になるもの(ハンドラーと Durable Object)だけを export する。
// 定数などを export すると workerd が起動しない
export { BackupScheduler } from './scheduler';

/**
 * 生成はすべて1つの BackupScheduler を通す(scheduler.ts)。同じ Worker の Durable Object は
 * バインディングでなく exports から呼ぶ。exports の型は Cloudflare.GlobalProps で付けられるが、
 * アプリの型(.cloudflare/types)とぶつかるので、ここで付ける
 */
function scheduler(): DurableObjectStub<BackupScheduler> {
	const namespaces = exports as unknown as {
		BackupScheduler: DurableObjectNamespace<BackupScheduler>;
	};
	return namespaces.BackupScheduler.getByName('default');
}

const DOWNLOADABLE_FILES: Record<string, { contentType: string; disposition: string }> = {
	'emergency.html': {
		contentType: 'text/html; charset=utf-8',
		disposition: 'inline'
	},
	'emergency.pdf': {
		contentType: 'application/pdf',
		disposition: 'inline; filename="emergency.pdf"'
	},
	'emergency.md': {
		contentType: 'text/markdown; charset=utf-8',
		disposition: 'inline'
	},
	'scores.csv': {
		contentType: 'text/csv; charset=utf-8',
		disposition: 'attachment; filename="scores.csv"'
	},
	'state.json': {
		contentType: 'application/json; charset=utf-8',
		disposition: 'attachment; filename="state.json"'
	},
	'event-log.ndjson': {
		contentType: 'application/x-ndjson; charset=utf-8',
		disposition: 'attachment; filename="event-log.ndjson"'
	},
	'manifest.json': {
		contentType: 'application/json; charset=utf-8',
		disposition: 'inline'
	}
};

/** D1 に依存せず対象大会を特定する (障害時でも download を動かすため) */
async function resolveTournamentIdForDownload(env: Env): Promise<string | null> {
	if (env.TOURNAMENT_ID) return env.TOURNAMENT_ID;
	const pointer = await env.BACKUP_BUCKET.get(CURRENT_TOURNAMENT_KEY);
	if (!pointer) return null;
	return (await pointer.text()).trim() || null;
}

const app = new Hono<{ Bindings: Env }>();

/**
 * 秘密の値を、かかる時間から中身も長さも漏らさずに比べる。長さが違っても早く返さず、
 * 同じ長さどうしを比べてから結果を打ち消す(Cloudflare の例 "Using timingSafeEqual" と同じ形)。
 */
function timingSafeEqual(given: string, secret: string): boolean {
	const encoder = new TextEncoder();
	const givenBytes = encoder.encode(given);
	const secretBytes = encoder.encode(secret);
	return givenBytes.byteLength === secretBytes.byteLength
		? crypto.subtle.timingSafeEqual(givenBytes, secretBytes)
		: !crypto.subtle.timingSafeEqual(givenBytes, givenBytes);
}

// ダウンロード系: ?token=<DOWNLOAD_TOKEN> による簡易認証
app.use('*', async (c, next) => {
	if (c.req.method === 'POST') return next();
	const token = c.req.query('token') ?? '';
	if (!c.env.DOWNLOAD_TOKEN || !timingSafeEqual(token, c.env.DOWNLOAD_TOKEN)) {
		return c.text('Unauthorized', 401);
	}
	return next();
});

function isAuthorized(c: Context<{ Bindings: Env }>): boolean {
	const auth = c.req.header('authorization') ?? '';
	return Boolean(c.env.BACKUP_SECRET) && timingSafeEqual(auth, `Bearer ${c.env.BACKUP_SECRET}`);
}

// アプリが節目(試合の終了、対戦の確定、オーダーの提出など)に呼ぶ。少し待ってまとめて作る
app.post('/backup-request', async (c) => {
	if (!isAuthorized(c)) return c.text('Unauthorized', 401);
	const scheduledAt = await scheduler().request();
	return c.json({ ok: true, scheduledAt: new Date(scheduledAt).toISOString() }, 202);
});

app.post('/backup-now', async (c) => {
	if (!isAuthorized(c)) return c.text('Unauthorized', 401);
	try {
		const result = await scheduler().generateNow();
		return c.json({ ok: true, ...result });
	} catch (error) {
		console.error('manual backup failed', error);
		return c.json({ ok: false, error: String(error) }, 500);
	}
});

// バックアップ生成履歴 (snapshots/ のプレフィックス一覧)
app.get('/snapshots', async (c) => {
	const tournamentId = await resolveTournamentIdForDownload(c.env);
	if (!tournamentId) return c.json({ ok: false, error: 'no backup yet' }, 404);

	const listed = await c.env.BACKUP_BUCKET.list({
		prefix: `${snapshotsPrefix(tournamentId)}/`,
		delimiter: '/'
	});
	const timestamps = (listed.delimitedPrefixes ?? [])
		.map((p) => p.split('/').at(-2) ?? '')
		.filter(Boolean)
		.sort()
		.reverse();
	return c.json({ ok: true, tournamentId, snapshots: timestamps });
});

// 最新ファイルの配信: /emergency.html?token=... など
// ?snapshot=<timestamp> を付けると snapshots/ 配下の履歴版を取得できる
app.get('/:file', async (c) => {
	const file = c.req.param('file');
	const meta = DOWNLOADABLE_FILES[file];
	if (!meta) return c.text('Not found', 404);

	const tournamentId = await resolveTournamentIdForDownload(c.env);
	if (!tournamentId) return c.text('Backup not found', 404);

	const snapshot = c.req.query('snapshot');
	const dir = snapshot
		? `${snapshotsPrefix(tournamentId)}/${snapshot}`
		: latestPrefix(tournamentId);

	// If-None-Match を付けて取りに来たら(本部PCの取得スクリプト)、変わっていなければ 304 で返す
	const object = await c.env.BACKUP_BUCKET.get(`${dir}/${file}`, { onlyIf: c.req.raw.headers });
	if (!object) return c.text('Backup not found', 404);
	if (!('body' in object)) {
		return new Response(null, { status: 304, headers: { etag: object.httpEtag } });
	}

	const headers = new Headers();
	object.writeHttpMetadata(headers);
	headers.set('etag', object.httpEtag);
	headers.set('cache-control', 'no-cache');
	headers.set('content-type', meta.contentType);
	headers.set('content-disposition', meta.disposition);

	return new Response(object.body, { headers });
});

export default {
	fetch: app.fetch,

	// 安全網の見回り。前回の生成から変わっていたときだけ作る(scheduler.ts)。デプロイ済みの
	// 古い cron(*/2)が残っていても、それでは何もしない
	async scheduled(controller: ScheduledController, _env: Env, ctx: ExecutionContext) {
		if (controller.cron !== SAFETY_NET_CRON) {
			console.log('ignored cron', controller.cron);
			return;
		}
		ctx.waitUntil(
			scheduler()
				.checkForChanges()
				.catch((error: unknown) => console.error('backup check failed', error))
		);
	}
} satisfies ExportedHandler<Env>;
