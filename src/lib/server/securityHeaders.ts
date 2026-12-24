/**
 * すべての応答に付けるセキュリティ用のヘッダー。
 * CSP は SvelteKit が付ける(vite.config.ts の csp。インラインスクリプトに nonce を付けるため)。
 */
export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
	// 審判画面や管理画面を、別のサイトに埋め込ませない(クリックジャッキング対策)。
	// CSP の frame-ancestors と同じ。CSP を読まない古いブラウザ向け
	'x-frame-options': 'DENY',
	'x-content-type-options': 'nosniff',
	'referrer-policy': 'strict-origin-when-cross-origin',
	'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=()'
};

/** HTTPS のときだけ付ける。localhost の http で付けると、ブラウザがその後ずっと https で開こうとする */
export const HSTS_HEADER = 'max-age=31536000';

export function withSecurityHeaders(response: Response, url: URL): Response {
	// WebSocket の切り替え(101)の応答はヘッダーを変えられず、変える必要もない
	if (response.status === 101) return response;
	try {
		setHeaders(response.headers, url);
		return response;
	} catch {
		// fetch で受け取った応答などはヘッダーが変更不可。複製して付け直す
		const copy = new Response(response.body, response);
		setHeaders(copy.headers, url);
		return copy;
	}
}

function setHeaders(headers: Headers, url: URL): void {
	for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
		if (!headers.has(name)) headers.set(name, value);
	}
	if (url.protocol === 'https:' && !headers.has('strict-transport-security')) {
		headers.set('strict-transport-security', HSTS_HEADER);
	}
}
