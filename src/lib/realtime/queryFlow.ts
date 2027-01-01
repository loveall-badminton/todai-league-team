import type { LiveTopic } from './channels';
import type { RealtimeUpdate } from './updates';

export type RealtimeApplyResult = 'applied' | 'refresh' | 'ignore';

export interface RefreshOptions {
	/**
	 * サーバー側のエッジキャッシュ(最長 ttlSeconds 古い)を通さずに読む。エッジは失効の
	 * 通知を受けないので、変わったと分かっているときは true。リアルタイムの更新を受けた
	 * 取り直しと、取りこぼしを取り返す取り直し(つながった直後など)がそう。
	 * 定期の取り直し(切れている間のポーリング)だけが false
	 */
	fresh: boolean;
}

export interface RealtimeQueryFlowOptions<TTopic extends LiveTopic = LiveTopic> {
	refresh: (options: RefreshOptions) => Promise<unknown> | unknown;
	/**
	 * 届いた更新を手元のデータに直接当てる。当てたら 'applied'、関係なければ 'ignore'、
	 * 取り直しが要るなら 'refresh'。取り直しの合図(source: 'poll')では呼ばれない。
	 */
	applyUpdate?: (update: RealtimeUpdate<TTopic>) => RealtimeApplyResult;
	/** applyUpdate がないとき、取り直すかを決める。取り直しの合図では呼ばれない */
	shouldRefresh?: (update: RealtimeUpdate<TTopic>) => boolean;
	debounceMs?: number;
}

/**
 * リアルタイム更新を受けて、手元に当てるか取り直すかを決める。
 *
 * - source: 'poll' は「取りこぼしたかもしれないので取り直して」という合図(接続した直後、
 *   切れていた間、定期更新)。いつも取り直す。
 * - 取り直しは同時に 1 つだけ。取り直しの最中に届いた更新は、その結果に入っていないかも
 *   しれないので、終わったあとにもう一度だけ取り直す。
 */
export function createRealtimeQueryFlow<TTopic extends LiveTopic = LiveTopic>(
	options: RealtimeQueryFlowOptions<TTopic>
) {
	const debounceMs = options.debounceMs ?? 200;
	let refreshInFlight: Promise<void> | null = null;
	let refreshAgain = false;
	// 次の取り直しをエッジを通さずに行うか。重なった取り直しのどれかが fresh なら fresh にする
	let nextFresh = false;
	let debounceTimer: ReturnType<typeof setTimeout> | null = null;

	async function runRefreshes() {
		do {
			refreshAgain = false;
			const fresh = nextFresh;
			nextFresh = false;
			await options.refresh({ fresh });
		} while (refreshAgain);
	}

	function refreshOnce(fresh = false): Promise<void> {
		if (fresh) nextFresh = true;
		if (refreshInFlight) {
			refreshAgain = true;
			return refreshInFlight;
		}
		refreshInFlight = runRefreshes().finally(() => {
			refreshInFlight = null;
		});
		return refreshInFlight;
	}

	function cancelDebounce() {
		if (debounceTimer) clearTimeout(debounceTimer);
		debounceTimer = null;
	}

	return async function handleRealtimeUpdate(update: RealtimeUpdate<TTopic>): Promise<void> {
		if (update.source === 'poll') {
			cancelDebounce();
			await refreshOnce(update.fresh ?? false);
			return;
		}
		const result = options.applyUpdate?.(update);
		if (result === 'applied' || result === 'ignore') return;
		// 更新が届いた = エッジの値はもう古いかもしれない
		if (result === 'refresh') {
			cancelDebounce();
			await refreshOnce(true);
			return;
		}
		if (!(options.shouldRefresh?.(update) ?? true)) return;
		if (debounceMs <= 0) {
			await refreshOnce(true);
			return;
		}
		cancelDebounce();
		debounceTimer = setTimeout(() => {
			debounceTimer = null;
			// 待つ人がいないので、失敗はここで止める(知らせるのは refresh の側。RealtimeSync が表示する)
			refreshOnce(true).catch(() => {});
		}, debounceMs);
	};
}
