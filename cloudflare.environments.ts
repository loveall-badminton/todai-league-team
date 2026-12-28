/**
 * 環境ごとに違う値(Worker の名前、D1、レート制限の名前空間)。アプリ(cloudflare.config.ts)と
 * リアルタイム用 Worker(workers/realtime/cloudflare.config.ts)が同じものを読む。
 *
 * 環境は cf / vite の --mode で選ぶ(cloudflareEnvironment)。
 */
export interface CloudflareEnvironment {
	/** アプリの Worker */
	appWorker: string;
	/** Durable Object を置くリアルタイム用の Worker */
	realtimeWorker: string;
	/**
	 * D1。本番は id を書かない(Deploy Button で別のアカウントにも出すため)。cf deploy は
	 * デプロイ済みの Worker のバインディングを引き継ぎ、なければ同じ名前の D1 につなぐ(なければ作る)。
	 */
	d1: { name: string; id?: string };
	/** 認証のレート制限の名前空間。アカウント内で共有されるので環境ごとに別の値にする */
	authRateLimitNamespace: string;
}

const production: CloudflareEnvironment = {
	appWorker: 'todai-league',
	realtimeWorker: 'todai-league-realtime',
	d1: { name: 'todai-league' },
	authRateLimitNamespace: '1001'
};

const staging: CloudflareEnvironment = {
	appWorker: 'todai-league-staging',
	realtimeWorker: 'todai-league-realtime-staging',
	d1: { name: 'todai-league-staging', id: '2567dcc1-fb46-4269-90b5-04e5605d3c25' },
	authRateLimitNamespace: '2001'
};

/**
 * 手元(vite dev、vite preview、テスト、e2e)で使う D1 の ID。cf の d1 コマンドは名前でなく ID で
 * データベースを指すので、手元では固定の ID を持たせる。本物のデータベースではない。
 */
export const LOCAL_D1_ID = '00000000-0000-4000-8000-00000000d1d1';

/**
 * mode ごとの値。
 * - staging: staging の Worker と D1
 * - production(vite build / cf build の既定)と undefined: 本番の Worker と D1
 * - それ以外(development、test): 本番の名前で、D1 だけ手元の ID
 */
export function cloudflareEnvironment(mode: string | undefined): CloudflareEnvironment {
	if (mode === 'staging') return staging;
	if (mode === undefined || mode === 'production') return production;
	return { ...production, d1: { ...production.d1, id: LOCAL_D1_ID } };
}

/** 両方の Worker で揃える互換性の設定 */
export const COMPATIBILITY_DATE = '2026-06-03';
export const COMPATIBILITY_FLAGS = ['nodejs_als', 'nodejs_compat'];

/**
 * Workers Logs とトレース。トレースは出した Worker(本番と staging)でだけ取る。手元の workerd は
 * トレースを送る先が無く、送れなかったという行を大量にログに出すため
 */
export function observability(mode: string | undefined) {
	const deployed = mode === undefined || mode === 'production' || mode === 'staging';
	return {
		logs: { enabled: true, invocationLogs: true },
		traces: { enabled: deployed }
	};
}
