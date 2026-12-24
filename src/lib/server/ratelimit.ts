/**
 * 認証系エンドポイントのレート制限。
 *
 * Workers Rate Limiting バインディング(cloudflare.config.ts の AUTH_RATE_LIMITER)を使う。以前は D1 の
 * rate_limits テーブルで数えていたが、リクエストごとに D1 の読み書きが発生し、読んでから書くまでが
 * 不可分でないため同時リクエストで上限をすり抜けられ、古い行も消えずに溜まり続けていた。
 *
 * 上限(会場では観客・関係者が同じ Wi-Fi = 同一 IP からログインするため、IP 単位で 30 回/分)は
 * cloudflare.config.ts 側で設定する。カウントは Cloudflare のロケーション単位で、厳密ではない。
 * 不正利用の抑止が目的なので、バインディングが無い・失敗したときは通す(fail-open)。
 */
export type RateLimiter = {
	limit(options: { key: string }): Promise<{ success: boolean }>;
};

export type RateLimitCheck = {
	allowed: boolean;
	retryAfterSeconds: number;
};

/** cloudflare.config.ts の simple.period と揃える */
export const RATE_LIMIT_PERIOD_SECONDS = 60;

export async function checkRateLimit(
	limiter: RateLimiter | undefined,
	key: string
): Promise<RateLimitCheck> {
	if (!limiter) return { allowed: true, retryAfterSeconds: 0 };
	try {
		const { success } = await limiter.limit({ key });
		return success
			? { allowed: true, retryAfterSeconds: 0 }
			: { allowed: false, retryAfterSeconds: RATE_LIMIT_PERIOD_SECONDS };
	} catch (err) {
		console.error('[ratelimit] limiter failed; allowing request', err);
		return { allowed: true, retryAfterSeconds: 0 };
	}
}

/** 制限を超えていれば 429 の応答を返す。キーは接続元 IP */
export async function rateLimitResponse(
	limiter: RateLimiter | undefined,
	request: Request
): Promise<Response | null> {
	const ip = request.headers.get('cf-connecting-ip') ?? 'unknown';
	const check = await checkRateLimit(limiter, ip);
	if (check.allowed) return null;
	return new Response('Too Many Requests', {
		status: 429,
		headers: { 'retry-after': String(check.retryAfterSeconds) }
	});
}
