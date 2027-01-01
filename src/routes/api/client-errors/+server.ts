import * as v from 'valibot';
import { requireUser } from '#lib/server/auth/access.ts';
import { clientErrorReportSchema } from '#lib/clientErrors.ts';
import { readLimitedBody } from '#lib/server/readLimitedBody.ts';
import type { RequestHandler } from './$types';

/** 報告 1 件の大きさの上限(スキーマの上限の合計より少し大きい) */
const MAX_BODY_BYTES = 8_000;

/**
 * 画面で起きたエラーの報告を受け、Workers Logs に 1 行の JSON で残す。
 * ダッシュボードのログで event = "client_error" を絞り込めば一覧できる。
 * ログインしていなければ、ここに来る前に 401 になる(hooks の handleAuth)。
 */
export const POST: RequestHandler = async ({ request }) => {
	const user = requireUser();

	const text = await readLimitedBody(request, MAX_BODY_BYTES);
	if (text === null) return new Response(null, { status: 413 });

	let json: unknown;
	try {
		json = JSON.parse(text);
	} catch {
		return new Response(null, { status: 400 });
	}
	const parsed = v.safeParse(clientErrorReportSchema, json);
	if (!parsed.success) return new Response(null, { status: 400 });

	console.error(
		JSON.stringify({
			event: 'client_error',
			...parsed.output,
			userId: user.id,
			role: 'role' in user && typeof user.role === 'string' ? user.role : null,
			userAgent: request.headers.get('user-agent')?.slice(0, 300) ?? null
		})
	);
	return new Response(null, { status: 204 });
};
