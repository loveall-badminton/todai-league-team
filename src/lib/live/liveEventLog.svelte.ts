/** 取り直しができるデータの出どころ。SvelteKit の remote query のプロキシがそのまま渡せる */
export interface RefreshableSource<T> {
	readonly current: T | undefined;
	refresh(): Promise<void>;
}

export type LiveEventApplyResult = 'applied' | 'ignore' | 'gap';

export interface LiveEventLogOptions<TState, TEvent> {
	/**
	 * データの出どころ。最初の load() で一度だけ呼び、以後は同じものを refresh() で取り直す。
	 *
	 * remote query を `await getX(arg)` で毎回作ると、前のプロキシが GC されるまで
	 * SvelteKit が前回の結果をリクエストなしで返すため、取り直しにならない。
	 */
	source: () => RefreshableSource<TState>;
	/**
	 * 取りこぼしを取り返すときの読み込み(load({ fresh: true })と、連番の飛びで読み込み直すとき)。
	 * サーバー側のエッジキャッシュを通さずに読む。無ければ source を使う
	 */
	freshSource?: () => Promise<TState>;
	/**
	 * 状態にイベントを 1 つ足す。足した状態、すでに含まれていて不要なら null、
	 * 連番が飛んでいてつなげられないなら 'gap' を返す。
	 */
	apply: (state: TState, event: TEvent) => TState | 'gap' | null;
}

/**
 * サーバーから取ったスナップショットに、リアルタイムで届く連番つきのイベントを足していく。
 *
 * - 読み込み中に届いたイベントは貯めておき、読み込み結果に足し直す。結果に含まれて
 *   いるものは apply が null を返して飛ばされるので、取りこぼしも二重計上もない。
 * - 読み込みが重なったら、最後に始めたものの結果だけを使う。
 * - 連番の飛びは push() が 'gap' で知らせる。読み込み直すか reset() するかは呼び出し側が決める。
 *   読み込み結果に足し直すときに飛びがあれば、一度だけ自分で読み込み直す。
 */
export class LiveEventLog<TState, TEvent> {
	#current: TState | null = $state.raw(null);
	#loading = $state(false);
	#options: LiveEventLogOptions<TState, TEvent>;
	#source: RefreshableSource<TState> | undefined;
	#loadSeq = 0;
	/** 読み込み中だけ配列。その間に届いたイベント */
	#pending: TEvent[] | null = null;

	constructor(options: LiveEventLogOptions<TState, TEvent>) {
		this.#options = options;
	}

	/** いまの状態。まだ読み込んでいない、または reset() したあとは null */
	get current(): TState | null {
		return this.#current;
	}

	get loading(): boolean {
		return this.#loading;
	}

	/** fresh: 取りこぼしを取り返す読み込み。freshSource があればそちらで読む */
	async load(options: { fresh?: boolean } = {}): Promise<void> {
		await this.#load(false, options.fresh ?? false);
	}

	async #read(fresh: boolean): Promise<TState | undefined> {
		if (fresh && this.#options.freshSource) return this.#options.freshSource();
		this.#source ??= this.#options.source();
		await this.#source.refresh();
		return this.#source.current;
	}

	async #load(isRetry: boolean, fresh: boolean): Promise<void> {
		const seq = ++this.#loadSeq;
		this.#pending ??= [];
		this.#loading = true;
		let data: TState | undefined;
		try {
			data = await this.#read(fresh);
		} catch (error) {
			if (seq === this.#loadSeq) {
				this.#pending = null;
				this.#loading = false;
			}
			throw error;
		}
		// あとから始めた読み込みがあれば、そちらに任せる
		if (seq !== this.#loadSeq) return;
		const pending = this.#pending ?? [];
		this.#pending = null;
		this.#loading = false;
		if (data === undefined) return;

		let state: TState = data;
		let hasGap = false;
		for (const event of pending) {
			const next = this.#options.apply(state, event);
			if (next === 'gap') hasGap = true;
			else if (next !== null) state = next;
		}
		this.#current = state;
		// 飛びは読み込んだ値が古かったということなので、読み込み直しはエッジを通さない
		if (hasGap && !isRetry) await this.#load(true, true);
	}

	/** イベントを足す。読み込み中は貯めておき、読み込み結果に足し直す */
	push(event: TEvent): LiveEventApplyResult {
		if (this.#pending) {
			this.#pending.push(event);
			return 'ignore';
		}
		const state = this.#current;
		if (state === null) return 'ignore';
		const next = this.#options.apply(state, event);
		if (next === 'gap') return 'gap';
		if (next === null) return 'ignore';
		this.#current = next;
		return 'applied';
	}

	/** 持っている状態を捨てる。次に load() するまで push() は無視される */
	reset(): void {
		this.#current = null;
	}
}
