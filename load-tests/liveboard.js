// LiveBoard(Durable Object)耐久テスト
//
// 観戦者が実際のブラウザと同じように live-board チャンネルへ WebSocket を張り続け、
// 審判が得点を入れ続ける中で、LiveBoard 1 インスタンスが
//   - 数百本の接続保持 + 20 秒ごとの ping/pong
//   - 得点ごとの全接続への broadcast
//   - 接続の張り直し(スマホのロック・アプリ切替から戻った時、再読み込み)と resync
//   - 途中の一斉再接続(会場 Wi-Fi 瞬断の想定)
// に耐えられるか、配信遅延・接続失敗・切断を測る。
//
// 実行例:
//   k6 run load-tests/liveboard.js -e BASE_URL=https://todai-league-staging.qwg2pfmvzk.workers.dev
//   k6 run load-tests/liveboard.js -e DURATION=60m -e VIEWERS=500 -e REFEREE_COUNT=50

import { WebSocket } from 'k6/websockets';
import { setInterval, clearInterval, setTimeout, clearTimeout } from 'k6/timers';
import { sleep } from 'k6';
import { Counter, Rate, Trend } from 'k6/metrics';
import {
	BASE_URL,
	REMOTE,
	TIE_IDS,
	VIEWER_ACCOUNT_COUNT,
	callQuery,
	getPage,
	randomBetween,
	setupSessions,
	setupTimeoutFor,
	viewerCookieFor
} from './lib/common.js';
import { REFEREE_COUNT, refereeCycle } from './lib/referee.js';

const VIEWERS = parseInt(__ENV.VIEWERS || '500', 10);
const DURATION = __ENV.DURATION || '30m';
const RAMP = __ENV.RAMP || '2m';
// 1 接続を保持する秒数。アプリ内のページ移動では接続を使い回すため張り直さないが、スマホのロック/
// アプリ切替からの復帰や再読み込みでは張り直す。その間隔の代わり。切れたら次の iteration で張り直す
const HOLD_MIN_SEC = parseFloat(__ENV.HOLD_MIN_SEC || '120');
const HOLD_MAX_SEC = parseFloat(__ENV.HOLD_MAX_SEC || '480');
// 一斉再接続(STORM=0 で無効)。テスト中盤に VIEWERS 本の新規接続を同時に張る
const STORM = __ENV.STORM !== '0';
const STORM_AT = __ENV.STORM_AT || '10m';

// クライアント実装(liveChannel.svelte.ts)と同じ値
const PING_INTERVAL_MS = 20000;
const HELLO_TIMEOUT_MS = 10000;
const LIVE_BOARD_CHANNEL = 'live-board';

const wsConnectSuccess = new Rate('ws_connect_success');
const wsUnexpectedClose = new Rate('ws_unexpected_close');
const wsErrors = new Counter('ws_errors');
const wsHelloTimeouts = new Counter('ws_hello_timeouts');
const wsHelloLatency = new Trend('ws_hello_latency', true);
const wsPongRtt = new Trend('ws_pong_rtt', true);
/** サーバーが updated を作った時刻(message.at)から受信までの遅延。k6 側の時計ずれを含む */
const wsUpdateLatency = new Trend('ws_update_latency', true);
const wsUpdatesReceived = new Counter('ws_updates_received');
const wsResyncFailed = new Counter('ws_resync_failed');
const viewerRefetches = new Counter('viewer_refetches');

const scenarios = {
	ws_viewers: {
		executor: 'ramping-vus',
		exec: 'wsViewer',
		startVUs: 0,
		stages: [
			{ duration: RAMP, target: VIEWERS },
			{ duration: DURATION, target: VIEWERS },
			{ duration: '1m', target: 0 }
		],
		gracefulRampDown: '30s',
		gracefulStop: '30s'
	}
};
// REFEREE_COUNT=0 で審判なし(別プロセスで観戦者1人分だけ計測する用途など)
if (REFEREE_COUNT > 0) {
	scenarios.referees = {
		executor: 'constant-vus',
		exec: 'referee',
		vus: REFEREE_COUNT,
		duration: DURATION,
		startTime: RAMP,
		gracefulStop: '30s'
	};
}
if (STORM) {
	scenarios.reconnect_storm = {
		executor: 'per-vu-iterations',
		exec: 'stormViewer',
		vus: VIEWERS,
		iterations: 1,
		startTime: STORM_AT,
		maxDuration: '5m'
	};
}

export const options = {
	scenarios: scenarios,
	setupTimeout: setupTimeoutFor(VIEWER_ACCOUNT_COUNT),
	thresholds: {
		ws_connect_success: ['rate>0.99'],
		ws_unexpected_close: ['rate<0.01'],
		ws_hello_timeouts: ['count<1'],
		ws_update_latency: ['p(95)<2000', 'p(99)<5000'],
		ws_pong_rtt: ['p(95)<1000'],
		command_duration: ['p(95)<1000', 'p(99)<3000'],
		status_504: ['count<1'],
		status_429: ['count<1'],
		checks: ['rate>0.99'],
		// サーバーが落ちている状態で課金だけ進まないよう、2 割超えたら打ち切る
		server_error_rate: [{ threshold: 'rate<0.2', abortOnFail: true, delayAbortEval: '1m' }]
	}
};

export function setup() {
	return setupSessions();
}

export function referee(data) {
	refereeCycle(data);
}

// VU をまたいで seqNo を引き継ぎ、再接続時に resync を送る(実クライアントと同じ)
let lastSeqNo = null;

function wsUrl() {
	const pk = Math.random().toString(36).slice(2) + Date.now().toString(36);
	return (
		BASE_URL.replace(/^http/, 'ws') + '/parties/live-board/' + LIVE_BOARD_CHANNEL + '?_pk=' + pk
	);
}

/**
 * 1 iteration = ページを開く → WS を張って holdSec 秒見続ける → 閉じる。
 * 観戦者の 7 割は進行表(/live)、3 割は対戦詳細(/live/ties/[tieId])を見る想定。
 */
function runViewer(data, holdSec, loadPage) {
	const cookie = viewerCookieFor(data);
	const watchesTie = Math.random() < 0.3;
	const tieId = TIE_IDS[Math.floor(Math.random() * TIE_IDS.length)];
	const pagePath = watchesTie ? '/live/ties/' + tieId : '/live';

	if (loadPage) getPage(pagePath, cookie);

	function refetch(reason) {
		viewerRefetches.add(1, { reason: reason });
		if (watchesTie) {
			callQuery(REMOTE.tieDetail, tieId, cookie, pagePath, { trigger: reason });
		} else {
			callQuery(REMOTE.schedule, undefined, cookie, pagePath, { trigger: reason });
		}
	}

	/** 各ページの applyUpdate と同じ判定で「差分適用で済まず再取得になる」更新を拾う */
	function needsRefetch(message) {
		const topics = message.topics || [];
		const schedule = message.data && message.data.schedule;
		if (!topics.includes('schedule')) return false;
		if (watchesTie) return !!(schedule && schedule.tieIds && schedule.tieIds.includes(tieId));
		return !(schedule && schedule.ties && schedule.ties.length);
	}

	const connectStartedAt = Date.now();
	const ws = new WebSocket(wsUrl(), null, {
		headers: { Cookie: cookie, Origin: BASE_URL }
	});

	let opened = false;
	let closingByUs = false;
	let gotHello = false;
	let pingTimer = null;
	let pingSentAt = 0;
	let helloTimer = null;
	let holdTimer = null;

	function shutdown() {
		closingByUs = true;
		if (pingTimer) clearInterval(pingTimer);
		if (helloTimer) clearTimeout(helloTimer);
		if (holdTimer) clearTimeout(holdTimer);
		ws.close();
	}

	ws.onopen = function () {
		opened = true;
		wsConnectSuccess.add(true);
		helloTimer = setTimeout(function () {
			if (!gotHello) {
				wsHelloTimeouts.add(1);
				shutdown();
			}
		}, HELLO_TIMEOUT_MS);
		pingTimer = setInterval(function () {
			pingSentAt = Date.now();
			ws.send(JSON.stringify({ type: 'ping', at: new Date().toISOString() }));
		}, PING_INTERVAL_MS);
		holdTimer = setTimeout(shutdown, holdSec * 1000);
	};

	ws.onmessage = function (event) {
		let message;
		try {
			message = JSON.parse(event.data);
		} catch {
			return;
		}
		const now = Date.now();
		if (message.type === 'hello') {
			gotHello = true;
			wsHelloLatency.add(now - connectStartedAt);
			if (lastSeqNo === null) {
				if (typeof message.seqNo === 'number') lastSeqNo = message.seqNo;
			} else {
				if (typeof message.seqNo === 'number' && message.seqNo < lastSeqNo) {
					lastSeqNo = message.seqNo;
				}
				ws.send(JSON.stringify({ type: 'resync', sinceSeqNo: lastSeqNo }));
			}
		} else if (message.type === 'pong') {
			if (pingSentAt) wsPongRtt.add(now - pingSentAt);
		} else if (message.type === 'updated') {
			wsUpdatesReceived.add(1);
			if (typeof message.seqNo === 'number') lastSeqNo = message.seqNo;
			const at = Date.parse(message.at);
			if (!isNaN(at)) wsUpdateLatency.add(Math.max(0, now - at));
			if (needsRefetch(message)) refetch('updated');
		} else if (message.type === 'resync_failed') {
			wsResyncFailed.add(1);
			refetch('resync_failed');
		}
	};

	ws.onerror = function (e) {
		wsErrors.add(1);
		if (!opened) {
			wsConnectSuccess.add(false);
			console.warn('ws connect failed: ' + (e && e.error));
		}
	};

	ws.onclose = function () {
		if (opened) wsUnexpectedClose.add(!closingByUs);
		if (pingTimer) clearInterval(pingTimer);
		if (helloTimer) clearTimeout(helloTimer);
		if (holdTimer) clearTimeout(holdTimer);
	};
}

export function wsViewer(data) {
	runViewer(data, randomBetween(HOLD_MIN_SEC, HOLD_MAX_SEC), true);
}

/**
 * 一斉再接続: ページ再読込はせず WS だけ一気に張り直す(PartySocket の自動再接続に相当)。
 * クライアントの接続ジッター(0.5〜3.5 秒)だけ散らす。
 */
export function stormViewer(data) {
	sleep(randomBetween(0.5, 3.5));
	runViewer(data, 60, false);
}
