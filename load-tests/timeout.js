// タイムアウト(504)耐久テスト
//
// 7/5 本番では全リクエストの 27% が 504 だった。原因候補(LiveBoard へのキャッシュ集中、
// 得点ごとのキャッシュ全失効による D1 再計算、MatchActionCoordinator の直列化)を
// 長時間踏み続け、504・5xx・タイムアウト・応答時間の悪化が起きないかを見る。
//
// 観戦者は「WebSocket が死んでポーリングに落ちた」最悪ケースを想定し、実クライアントの
// フォールバックと同じく 15 秒(+最大 50% ジッター)ごとに remote query を叩く。
// 審判は得点 → undo を続け、得点のたびにキャッシュ失効を起こし続ける。
//
// 実行例:
//   k6 run load-tests/timeout.js -e BASE_URL=https://todai-league-staging.qwg2pfmvzk.workers.dev
//   k6 run load-tests/timeout.js -e DURATION=60m

import { sleep } from 'k6';
import {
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
// RealtimeSync の pollInterval(/live・/live/ties とも 15 秒)と computePollDelay のジッター
const POLL_INTERVAL_SEC = 15;
// 1 iteration でポーリングする回数(その後ページを開き直す)
const POLLS_PER_VISIT = parseInt(__ENV.POLLS_PER_VISIT || '8', 10);

export const options = {
	scenarios: {
		polling_viewers: {
			executor: 'ramping-vus',
			exec: 'pollingViewer',
			startVUs: 0,
			stages: [
				{ duration: RAMP, target: VIEWERS },
				{ duration: DURATION, target: VIEWERS },
				{ duration: '1m', target: 0 }
			],
			gracefulRampDown: '30s',
			gracefulStop: '30s'
		},
		referees: {
			executor: 'constant-vus',
			exec: 'referee',
			vus: REFEREE_COUNT,
			duration: DURATION,
			startTime: RAMP,
			gracefulStop: '30s'
		}
	},
	setupTimeout: setupTimeoutFor(VIEWER_ACCOUNT_COUNT),
	thresholds: {
		status_504: ['count<1'],
		status_5xx: ['count<1'],
		status_429: ['count<1'],
		request_timeouts: ['count<1'],
		remote_errors: ['count<1'],
		'http_req_duration{kind:page}': ['p(95)<2000', 'p(99)<5000'],
		// 「遅いけど返っている」を見逃さないよう最大値も見る
		'http_req_duration{kind:query}': ['p(95)<1500', 'p(99)<5000', 'max<15000'],
		'http_req_duration{kind:command}': ['p(95)<1000', 'p(99)<3000'],
		checks: ['rate>0.99'],
		server_error_rate: [{ threshold: 'rate<0.2', abortOnFail: true, delayAbortEval: '1m' }]
	}
};

export function setup() {
	return setupSessions();
}

export function referee(data) {
	refereeCycle(data);
}

/** 1 iteration = ページを開く → POLLS_PER_VISIT 回ポーリング(7 割 /live、3 割対戦詳細) */
export function pollingViewer(data) {
	const cookie = viewerCookieFor(data);
	const watchesTie = Math.random() < 0.3;
	const tieId = TIE_IDS[Math.floor(Math.random() * TIE_IDS.length)];
	const pagePath = watchesTie ? '/live/ties/' + tieId : '/live';

	getPage(pagePath, cookie);

	for (let i = 0; i < POLLS_PER_VISIT; i++) {
		sleep(POLL_INTERVAL_SEC + randomBetween(0, POLL_INTERVAL_SEC * 0.5));
		if (watchesTie) {
			callQuery(REMOTE.tieDetail, tieId, cookie, pagePath);
		} else {
			callQuery(REMOTE.schedule, undefined, cookie, pagePath);
		}
	}
}
