import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { admin, username } from 'better-auth/plugins';
import { sveltekitCookies } from 'better-auth/svelte-kit';
import { getRequestEvent } from '$app/server';
import { getDb } from '#lib/server/db/index.ts';

export const createAuth = (d1: D1Database, options: { secret: string; url: string }) =>
	betterAuth({
		baseURL: options.url,
		secret: options.secret,
		emailAndPassword: { enabled: true },
		session: {
			// Cookie キャッシュが有効な間は DB を見ずにセッションを信用するため、停止・権限変更・
			// セッション失効の反映がこの時間だけ遅れる。大会中の運用を考えて 5 分に抑える。
			// (変更系リクエストは hooks.server.ts で disableCookieCache して毎回 DB 検証する)
			cookieCache: { enabled: true, maxAge: 5 * 60, strategy: 'compact' },
			deferSessionRefresh: true
		},
		plugins: [
			username({
				minUsernameLength: 3,
				maxUsernameLength: 64,
				usernameValidator: (value) => /^[a-z0-9_.-]+$/.test(value)
			}),
			admin({
				defaultRole: 'user',
				adminRoles: ['admin']
			}),
			sveltekitCookies(getRequestEvent)
		],
		database: drizzleAdapter(getDb(d1), { provider: 'sqlite' })
	});
