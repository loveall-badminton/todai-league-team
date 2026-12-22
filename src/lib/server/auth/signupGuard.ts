/**
 * better-auth の公開サインアップ API (`/api/auth/sign-up/*`) を外部から叩けないようにする。
 *
 * アカウント作成は「初回管理者のブートストラップ」と「管理画面からの作成」だけで、どちらも
 * サーバー内で `auth.api.*` を直接呼ぶため HTTP エンドポイントは通らない。エンドポイントを
 * 開けたままだと、誰でも participant 権限のアカウントを作ってログイン必須の画面を閲覧できてしまう。
 *
 * 例外:
 * - localhost(ローカル開発・e2e・ローカル向けシードスクリプト)
 * - `ALLOW_PUBLIC_SIGNUP=true` を設定した環境(ステージングへのシード投入時に一時的に使う)
 */
const SIGN_UP_PATH_PREFIX = '/api/auth/sign-up';

const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]', '0.0.0.0']);

export function isSignUpPath(pathname: string): boolean {
	return pathname === SIGN_UP_PATH_PREFIX || pathname.startsWith(`${SIGN_UP_PATH_PREFIX}/`);
}

export function isPublicSignUpBlocked(params: {
	pathname: string;
	hostname: string;
	allowPublicSignUp?: string | null;
}): boolean {
	if (!isSignUpPath(params.pathname)) return false;
	if (LOCAL_HOSTNAMES.has(params.hostname)) return false;
	if (params.allowPublicSignUp?.trim().toLowerCase() === 'true') return false;
	return true;
}
