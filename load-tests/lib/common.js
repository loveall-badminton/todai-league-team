// k6 耐久テスト共通ヘルパー(liveboard.js / timeout.js から import する)
//
// - 認証: AUTH_RATE_LIMIT(IP あたり 30 回/分)に引っかからないようペースを落としてログインする
// - SvelteKit remote 関数(query / command)を実ブラウザと同じ形式で呼ぶ
// - remote 関数は失敗しても HTTP 200 + {type:'error'} を返すため、ボディまで見て成否を判定する
// - 429 / 504 / 5xx / タイムアウトを個別のメトリクスとして数える

import http from 'k6/http';
import encoding from 'k6/encoding';
import { check, sleep, fail } from 'k6';
import { Counter, Rate, Trend } from 'k6/metrics';

export const BASE_URL = (__ENV.BASE_URL || 'http://localhost:4173').replace(/\/$/, '');
export const ADMIN_EMAIL = __ENV.ADMIN_EMAIL || 'testadmin@accounts.local';
export const ADMIN_PASSWORD = __ENV.ADMIN_PASSWORD || 'TestAdmin123';
export const VIEWER_PASSWORD = 'LoadTest123';
/** 視聴者として使い回すセッション数(ログイン回数制限のため多くはできない) */
export const VIEWER_ACCOUNT_COUNT = parseInt(__ENV.VIEWER_ACCOUNT_COUNT || '10', 10);
/** 1 リクエストのタイムアウト。Cloudflare の 504 より先に k6 側で切らないよう長めにとる */
export const REQUEST_TIMEOUT = __ENV.REQUEST_TIMEOUT || '60s';

// 認証系 mutation を IP あたり 30 回/分未満に抑える間隔
const AUTH_INTERVAL_SEC = 2.2;

/** setup() の所要時間見積もり(options.setupTimeout 用) */
export function setupTimeoutFor(accountCount) {
	return Math.ceil((accountCount * 2 + 1) * AUTH_INTERVAL_SEC + 60) + 's';
}

// ── メトリクス ───────────────────────────────────────────────────────────────

export const status429 = new Counter('status_429');
export const status504 = new Counter('status_504');
export const status5xx = new Counter('status_5xx');
/** k6 側でタイムアウト/接続失敗(status 0) */
export const requestTimeouts = new Counter('request_timeouts');
/** HTTP は 2xx だが remote 関数が {type:'error'} を返した */
export const remoteErrors = new Counter('remote_errors');
/** サーバー起因の失敗率(5xx + タイムアウト)。暴走時の自動停止に使う */
export const serverErrorRate = new Rate('server_error_rate');
export const commandDuration = new Trend('command_duration', true);
export const queryDuration = new Trend('query_duration', true);

/** 全 HTTP 応答をここに通してステータス別に数える */
export function recordStatus(res, tags) {
	const s = res.status;
	if (s === 429) status429.add(1, tags);
	if (s === 504) status504.add(1, tags);
	if (s >= 500) status5xx.add(1, tags);
	if (s === 0) requestTimeouts.add(1, tags);
	serverErrorRate.add(s === 0 || s >= 500, tags);
}

// ── SvelteKit remote 関数 ────────────────────────────────────────────────────

/** SvelteKit の remote 関数 ID(ファイルパスの djb2 ハッシュ)。kit/src/utils/hash.js と同じ実装 */
function djb2(value) {
	let hash = 5381;
	let i = value.length;
	while (i) hash = (hash * 33) ^ value.charCodeAt(--i);
	return (hash >>> 0).toString(36);
}

export function remoteId(file, name) {
	return djb2(file) + '/' + name;
}

export const REMOTE = {
	rallyWon: remoteId('src/routes/referee/[matchId]/referee.remote.ts', 'rallyWonCommand'),
	undo: remoteId('src/routes/referee/[matchId]/referee.remote.ts', 'undoCommand'),
	schedule: remoteId('src/routes/live/(board)/live.remote.ts', 'getSchedulePageData'),
	tieDetail: remoteId('src/routes/live/ties/[tieId]/tie-detail.remote.ts', 'getTieDetail'),
	tieProgression: remoteId('src/routes/live/ties/[tieId]/tie-detail.remote.ts', 'getTieProgression')
};

/**
 * devalue.stringify 相当(このテストで使う「文字列」と「文字列値だけのフラットなオブジェクト」に限定)
 * して URL-safe base64 にする。kit の stringify_remote_arg と同じ出力になる。
 */
export function encodeRemoteArg(value) {
	if (value === undefined) return '';
	let json;
	if (typeof value === 'string') {
		json = JSON.stringify([value]);
	} else {
		const keys = Object.keys(value);
		const head = {};
		const tail = [];
		keys.forEach(function (k, i) {
			head[k] = i + 1;
			tail.push(value[k]);
		});
		json = JSON.stringify([head].concat(tail));
	}
	return encoding.b64encode(json, 'rawurl');
}

function parseRemoteBody(res) {
	try {
		return JSON.parse(res.body);
	} catch {
		return null;
	}
}

let loggedAppErrors = 0;

/**
 * requiredKey を渡すと、結果データにそのキーが含まれることまで確認する。
 * 審判系 command は失敗時も {type:'result'} の中に {error} を入れて返す(referee.remote.ts の
 * applyAction)ため、成功時にだけ入る scorePayload の有無で判定する。
 */
function remoteOk(res, requiredKey) {
	if (res.status !== 200) return false;
	const body = parseRemoteBody(res);
	if (!body || body.type !== 'result') {
		remoteErrors.add(1);
		return false;
	}
	if (requiredKey && String(body.data).indexOf('"' + requiredKey + '"') === -1) {
		remoteErrors.add(1);
		if (loggedAppErrors++ < 5) console.warn('remote app error: ' + String(body.data).slice(0, 300));
		return false;
	}
	return true;
}

export function callQuery(id, arg, cookie, pagePath, tags) {
	const payload = encodeRemoteArg(arg);
	const url = BASE_URL + '/_app/remote/' + id + (payload ? '?payload=' + payload : '');
	const allTags = Object.assign({ kind: 'query', name: 'query:' + id.split('/')[1] }, tags || {});
	const res = http.get(url, {
		headers: { Cookie: cookie, 'x-sveltekit-pathname': pagePath, 'x-sveltekit-search': '' },
		timeout: REQUEST_TIMEOUT,
		tags: allTags
	});
	recordStatus(res, allTags);
	queryDuration.add(res.timings.duration, allTags);
	const ok = remoteOk(res);
	check(
		res,
		{
			'query ok': function () {
				return ok;
			}
		},
		allTags
	);
	return ok;
}

/**
 * 審判系 command(rallyWonCommand / undoCommand)を呼ぶ。成功判定は scorePayload の有無。
 * command は x-sveltekit-pathname から route params(matchId)を解決するので必須。
 */
export function callCommand(id, arg, cookie, pagePath, tags) {
	const allTags = Object.assign(
		{ kind: 'command', name: 'command:' + id.split('/')[1] },
		tags || {}
	);
	const res = http.post(
		BASE_URL + '/_app/remote/' + id,
		JSON.stringify({ payload: encodeRemoteArg(arg), refreshes: [] }),
		{
			headers: {
				Cookie: cookie,
				Origin: BASE_URL,
				'Content-Type': 'application/json',
				'x-sveltekit-pathname': pagePath,
				'x-sveltekit-search': ''
			},
			timeout: REQUEST_TIMEOUT,
			tags: allTags
		}
	);
	recordStatus(res, allTags);
	commandDuration.add(res.timings.duration, allTags);
	const ok = remoteOk(res, 'scorePayload');
	check(
		res,
		{
			'command ok': function () {
				return ok;
			}
		},
		allTags
	);
	return ok;
}

export function getPage(path, cookie) {
	const tags = { kind: 'page', name: 'page:' + path.replace(/tie-\d+/, '[tieId]') };
	const res = http.get(BASE_URL + path, {
		headers: { Cookie: cookie },
		timeout: REQUEST_TIMEOUT,
		redirects: 0,
		tags: tags
	});
	recordStatus(res, tags);
	check(
		res,
		{
			'page 200': function (r) {
				return r.status === 200;
			}
		},
		tags
	);
	return res.status === 200;
}

// ── 認証 ─────────────────────────────────────────────────────────────────────

function extractSessionCookie(res) {
	const cookies = res.cookies || {};
	const names = ['__Secure-better-auth.session_token', 'better-auth.session_token'];
	for (let i = 0; i < names.length; i++) {
		const c = cookies[names[i]];
		if (c && c.length > 0 && c[0].value) return names[i] + '=' + c[0].value;
	}
	return null;
}

/** 認証 mutation。429 なら retry-after だけ待って再試行し、毎回ペースを空ける */
function authPost(path, body) {
	for (let attempt = 0; attempt < 5; attempt++) {
		const res = http.post(BASE_URL + path, JSON.stringify(body), {
			headers: { 'Content-Type': 'application/json', Origin: BASE_URL },
			timeout: REQUEST_TIMEOUT,
			tags: { kind: 'auth', name: 'auth:' + path }
		});
		sleep(AUTH_INTERVAL_SEC);
		if (res.status !== 429) return res;
		const wait = parseInt(res.headers['Retry-After'] || '30', 10);
		console.warn('auth rate limited on ' + path + ', waiting ' + wait + 's');
		sleep(wait);
	}
	return null;
}

export function login(email, password) {
	const res = authPost('/api/auth/sign-in/email', { email: email, password: password });
	return res && res.status === 200 ? extractSessionCookie(res) : null;
}

/** 既存アカウントならログイン、無ければ作成(作成時はそのままセッションが返る) */
export function loginOrCreateViewer(index) {
	const email = 'load-viewer-' + index + '@accounts.local';
	const cookie = login(email, VIEWER_PASSWORD);
	if (cookie) return cookie;
	const res = authPost('/api/auth/sign-up/email', {
		email: email,
		password: VIEWER_PASSWORD,
		name: 'Load Viewer ' + index
	});
	return res && res.status === 200 ? extractSessionCookie(res) : null;
}

/** setup() 共通: 審判(admin)1 セッション + 視聴者 N セッション */
export function setupSessions() {
	const refereeCookie = login(ADMIN_EMAIL, ADMIN_PASSWORD);
	if (!refereeCookie)
		fail('admin login failed — seed を実行済みか、BASE_URL が正しいか確認してください');

	const viewerCookies = [];
	for (let i = 0; i < VIEWER_ACCOUNT_COUNT; i++) {
		const cookie = loginOrCreateViewer(i);
		if (cookie) viewerCookies.push(cookie);
	}
	if (viewerCookies.length < VIEWER_ACCOUNT_COUNT) {
		fail(
			'viewer sessions: ' +
				viewerCookies.length +
				'/' +
				VIEWER_ACCOUNT_COUNT +
				' — 前提が崩れたままテストしないよう中止します'
		);
	}
	console.log('setup: 1 referee session, ' + viewerCookies.length + ' viewer sessions');
	return { refereeCookie: refereeCookie, viewerCookies: viewerCookies };
}

export function viewerCookieFor(data) {
	return data.viewerCookies[(__VU - 1) % data.viewerCookies.length];
}

// ── シードデータ ─────────────────────────────────────────────────────────────

export const MATCHES = JSON.parse(open(__ENV.ASSIGNMENTS_PATH || '../match-assignments.json'));

/** seed-staging-data.ts は 1 対戦 5 試合で match-001..005 → tie-001 のように振る */
export function tieIdForMatch(matchId) {
	const n = parseInt(matchId.replace('match-', ''), 10);
	return 'tie-' + String(Math.ceil(n / 5)).padStart(3, '0');
}

export const TIE_IDS = MATCHES.map(function (m) {
	return tieIdForMatch(m.matchId);
}).filter(function (t, i, arr) {
	return arr.indexOf(t) === i;
});

export function randomBetween(min, max) {
	return min + Math.random() * (max - min);
}
