export type LiveValueApplyResult = 'applied' | 'ignore' | 'refresh';

export interface LiveValueOptions<TValue, TPayload> {
	/** サーバーから取った値。リアクティブに読める getter を渡す */
	getServerValue: () => TValue;
	/** 値の版。大きいほど新しい(得点なら lastSeqNo) */
	getVersion: (value: TValue) => number;
	/**
	 * いまの値に届いた payload を足す。足した値、不要なら null、
	 * 足せないのでサーバーから取り直すべきなら 'refresh' を返す。
	 */
	apply: (payload: TPayload, current: TValue) => TValue | 'refresh' | null;
}

/**
 * サーバーから取った 1 つの値に、リアルタイムや操作の結果で届いた差分を重ねて見せる。
 * 重ねた値はサーバーの値より新しいあいだだけ使い、サーバーが追いついたらサーバーの値に戻る。
 */
export class LiveValue<TValue, TPayload> {
	#local: TValue | null = $state.raw(null);
	#options: LiveValueOptions<TValue, TPayload>;

	constructor(options: LiveValueOptions<TValue, TPayload>) {
		this.#options = options;
	}

	value: TValue = $derived.by(() => {
		const local = this.#local;
		const server = this.#options.getServerValue();
		if (local !== null && this.#options.getVersion(local) > this.#options.getVersion(server)) {
			return local;
		}
		return server;
	});

	apply(payload: TPayload): LiveValueApplyResult {
		// サーバーに追い越された古い値ではなく、いま見せている値に足す
		const result = this.#options.apply(payload, this.value);
		if (result === 'refresh') return 'refresh';
		if (result === null) return 'ignore';
		this.#local = result;
		return 'applied';
	}
}
