import * as v from 'valibot';

/**
 * 画面で起きたエラーを、サーバーのログ(Workers Logs)に残すための報告。
 * 審判のスマホで起きたエラーは、運営からは見えないので送ってもらう。
 * 送るのは src/hooks.client.ts、受けるのは src/routes/api/client-errors/+server.ts。
 */
export const CLIENT_ERROR_ENDPOINT = '/api/client-errors';

export const clientErrorReportSchema = v.object({
	kind: v.picklist(['handleError', 'error', 'unhandledrejection']),
	message: v.pipe(v.string(), v.maxLength(500)),
	stack: v.optional(v.pipe(v.string(), v.maxLength(4000))),
	path: v.pipe(v.string(), v.maxLength(300)),
	version: v.pipe(v.string(), v.maxLength(50))
});

export type ClientErrorReport = v.InferOutput<typeof clientErrorReportSchema>;

/** 1 回の読み込みで送る数の上限。同じエラーが繰り返し起きても、ログを埋めないようにする */
export const MAX_REPORTS_PER_PAGE = 5;

/** 原因がこのアプリにないので送らないエラー(ブラウザ拡張、ResizeObserver の既知の警告) */
function isNoise(message: string, stack: string | undefined): boolean {
	if (message.includes('ResizeObserver loop')) return true;
	return /(?:chrome|moz|safari(?:-web)?)-extension:\/\//.test(stack ?? '');
}

export function describeError(error: unknown): { message: string; stack?: string } {
	if (error instanceof Error) {
		return {
			message: `${error.name}: ${error.message}`.slice(0, 500),
			stack: error.stack?.slice(0, 4000)
		};
	}
	return { message: String(error).slice(0, 500) };
}

/**
 * 報告を送る関数を作る。同じ内容は 1 回だけ、1 回の読み込みで MAX_REPORTS_PER_PAGE 件まで送る。
 * @param send 報告を送る処理(テストで差し替える)
 */
export function createClientErrorReporter(send: (report: ClientErrorReport) => void) {
	const sent = new Set<string>();

	return function report(input: Omit<ClientErrorReport, 'message' | 'stack'> & { error: unknown }) {
		const { error, ...rest } = input;
		const { message, stack } = describeError(error);
		if (isNoise(message, stack)) return;

		const key = `${rest.kind}|${message}`;
		if (sent.has(key) || sent.size >= MAX_REPORTS_PER_PAGE) return;
		sent.add(key);

		send({ ...rest, message, stack });
	};
}

/** ページを離れる途中でも届くように sendBeacon で送り、使えなければ keepalive の fetch で送る */
export function sendClientErrorReport(report: ClientErrorReport) {
	const body = JSON.stringify(report);
	try {
		const blob = new Blob([body], { type: 'application/json' });
		if (navigator.sendBeacon?.(CLIENT_ERROR_ENDPOINT, blob)) return;
	} catch {
		// sendBeacon が使えない環境では下の fetch で送る
	}
	void fetch(CLIENT_ERROR_ENDPOINT, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body,
		keepalive: true
	}).catch(() => {
		// 報告の失敗は、利用者には関係ないので無視する
	});
}
