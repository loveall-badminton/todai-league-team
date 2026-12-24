import type { Handle } from '@sveltejs/kit/hooks';
import { building } from '$app/env';
import { env as workerEnv } from 'cloudflare:workers';
import { svelteKitHandler } from 'better-auth/svelte-kit';
import { createAuth } from '#lib/server/auth.ts';
import { getAuthProfile } from '#lib/server/auth/access.ts';
import { isPublicSignUpBlocked } from '#lib/server/auth/signupGuard.ts';
import { rateLimitResponse } from '#lib/server/ratelimit.ts';
import { isPartyPath } from '#lib/server/realtime/liveSocket.ts';
import { isStaticAsset } from './responseHeaders';

type Auth = ReturnType<typeof createAuth>;
type AuthEnv = Env & {
	BETTER_AUTH_SECRET?: string;
	BETTER_AUTH_URL?: string;
	ALLOW_PUBLIC_SIGNUP?: string;
};

/** ログインしていなくても開ける画面 */
const PUBLIC_PATHS = ['/auth/login', '/auth/bootstrap'];
/** locals.authProfile(チーム・審判の権限)を読む画面 */
const PROFILE_PATHS = ['/admin', '/ties', '/scores', '/referee', '/live'];

function isMutation(method: string) {
	return method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS';
}

function getAuthSecret(env: AuthEnv): string {
	const secret = env.BETTER_AUTH_SECRET?.trim();
	if (!secret) throw new Error('BETTER_AUTH_SECRET is not configured');
	return secret;
}

// Auth インスタンスは isolate 内で使い回す(D1 バインディングと origin ごと)
const authCache = new WeakMap<D1Database, Map<string, Auth>>();

function getAuth(db: D1Database, url: URL, env: AuthEnv): Auth {
	const origin = env.BETTER_AUTH_URL?.trim() || url.origin;
	let byOrigin = authCache.get(db);
	if (!byOrigin) {
		byOrigin = new Map();
		authCache.set(db, byOrigin);
	}
	let auth = byOrigin.get(origin);
	if (!auth) {
		auth = createAuth(db, { secret: getAuthSecret(env), url: origin });
		byOrigin.set(origin, auth);
	}
	return auth;
}

/**
 * セッションを確かめる。参照系は better-auth の Cookie キャッシュ(署名付き、auth.ts で 5 分)を
 * 信用し、D1 は読まない。切れた Cookie キャッシュは sveltekitCookies プラグインが応答で付け直す。
 * 変更系は Cookie キャッシュを使わず毎回 D1 で確かめる。失効・停止されたセッションで
 * 書き込みができる時間を無くすため。
 */
function getSession(auth: Auth, request: Request) {
	return auth.api.getSession({
		headers: request.headers,
		query: isMutation(request.method) ? { disableCookieCache: true } : undefined
	});
}

/**
 * 認証。better-auth の API と公開画面はそのまま通し(変更系はレート制限)、それ以外は
 * ログインを求める。ログイン済みなら locals.session / locals.user を入れて次の handle へ。
 */
export const handleAuth: Handle = async ({ event, resolve }) => {
	const { pathname } = event.url;
	if (isStaticAsset(pathname)) return resolve(event);

	if (!workerEnv.DB) throw new Error('No D1 binding: start the app with pnpm dev / pnpm preview');
	const env = workerEnv as AuthEnv;
	const auth = getAuth(workerEnv.DB, event.url, env);
	event.locals.auth = auth;

	const isPublic = pathname.startsWith('/api/auth') || PUBLIC_PATHS.includes(pathname);
	if (isPublic) {
		// アカウント作成はサーバー内の auth.api 呼び出しだけで行う。公開サインアップは塞ぐ。
		if (
			isPublicSignUpBlocked({
				pathname,
				hostname: event.url.hostname,
				allowPublicSignUp: env.ALLOW_PUBLIC_SIGNUP
			})
		) {
			return Response.json(
				{ code: 'SIGN_UP_DISABLED', message: 'Sign-up is disabled' },
				{ status: 403 }
			);
		}
		if (isMutation(event.request.method)) {
			const limited = await rateLimitResponse(workerEnv.AUTH_RATE_LIMITER, event.request);
			if (limited) return limited;
		}
		return svelteKitHandler({ event, resolve, auth, building });
	}

	const session = await getSession(auth, event.request);
	if (!session) {
		if (
			pathname.startsWith('/_app/remote/') ||
			pathname.startsWith('/api/') ||
			isPartyPath(pathname)
		) {
			return new Response('Unauthorized', { status: 401 });
		}
		const redirectTo = `${pathname}${event.url.search}`;
		return new Response(null, {
			status: 303,
			headers: { location: `/auth/login?redirectTo=${encodeURIComponent(redirectTo)}` }
		});
	}

	event.locals.session = session.session;
	event.locals.user = session.user;
	// authProfile は必要な画面だけで読む
	if (PROFILE_PATHS.some((prefix) => pathname.startsWith(prefix))) {
		event.locals.authProfile = await getAuthProfile(session.user);
	}
	return svelteKitHandler({ event, resolve, auth, building });
};
