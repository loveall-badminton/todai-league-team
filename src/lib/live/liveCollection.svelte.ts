export type LiveApplyResult = 'applied' | 'ignore';

export interface LiveCollectionOptions<TItem> {
	/** サーバーから取った行。リアクティブに読める getter を渡す */
	getServerItems: () => readonly TItem[];
	getId: (item: TItem) => string;
	/**
	 * 行または差分の版。大きいほど新しい。得点なら lastSeqNo、対戦なら updatedAt の時刻など。
	 * 差分にも版のフィールドを含めること。
	 */
	getVersion: (itemOrPatch: Partial<TItem>) => number | null | undefined;
}

/**
 * サーバーから取った行の一覧に、リアルタイムで届いた差分を重ねて見せる。
 *
 * 差分は版つきで持ち、サーバーの行より新しいあいだだけ表示に使う。
 * 取り直しの結果が古くても(キャッシュに当たったときなど)新しい差分は消えず、
 * サーバーが追いついた差分は表示に使われなくなり、次の prune() で捨てられる。
 */
export class LiveCollection<TItem> {
	#patches: Record<string, Partial<TItem>> = $state.raw({});
	#getServerItems: () => readonly TItem[];
	#getId: (item: TItem) => string;
	#getVersion: (itemOrPatch: Partial<TItem>) => number;

	constructor(options: LiveCollectionOptions<TItem>) {
		this.#getServerItems = options.getServerItems;
		this.#getId = options.getId;
		this.#getVersion = (itemOrPatch) => options.getVersion(itemOrPatch) ?? 0;
	}

	// $derived の中で作り直すだけで、作ったあとは変えないので SvelteMap はいらない
	#serverById: ReadonlyMap<string, TItem> = $derived.by(
		// eslint-disable-next-line svelte/prefer-svelte-reactivity
		() => new Map(this.#getServerItems().map((item) => [this.#getId(item), item]))
	);

	/** 差分を重ねた行。差分の版がサーバーの行より新しいものだけ重ねる */
	items: TItem[] = $derived.by(() => {
		const patches = this.#patches;
		const serverItems = this.#getServerItems();
		if (Object.keys(patches).length === 0) return [...serverItems];
		return serverItems.map((item) => {
			const patch = patches[this.#getId(item)];
			if (!patch || this.#getVersion(patch) <= this.#getVersion(item)) return item;
			return { ...item, ...patch };
		});
	});

	has(id: string): boolean {
		return this.#serverById.has(id);
	}

	/** 行の版。差分があればそれも含めた新しいほう。行がなければ null */
	version(id: string): number | null {
		const item = this.#serverById.get(id);
		if (!item) return null;
		const patch = this.#patches[id];
		const serverVersion = this.#getVersion(item);
		return patch ? Math.max(serverVersion, this.#getVersion(patch)) : serverVersion;
	}

	/**
	 * 差分を重ねる。いまの版より古い差分、一覧にない行への差分は無視する。
	 * 同じ版は重ね直す(同じイベントの再送など)。
	 */
	apply(id: string, patch: Partial<TItem>): LiveApplyResult {
		const item = this.#serverById.get(id);
		const current = this.version(id);
		if (!item || current === null || this.#getVersion(patch) < current) return 'ignore';
		// サーバーに追い越された古い差分とは混ぜない。混ぜると古い値がよみがえる
		const previous = this.#patches[id];
		const base =
			previous && this.#getVersion(previous) > this.#getVersion(item) ? previous : undefined;
		this.#patches = { ...this.#patches, [id]: { ...base, ...patch } };
		return 'applied';
	}

	/** サーバーが追いついた差分を捨てる。取り直しのあとに呼ぶ */
	prune(): void {
		const next: Record<string, Partial<TItem>> = {};
		let changed = false;
		for (const [id, patch] of Object.entries(this.#patches)) {
			const item = this.#serverById.get(id);
			if (item && this.#getVersion(patch) > this.#getVersion(item)) {
				next[id] = patch;
			} else {
				changed = true;
			}
		}
		if (changed) this.#patches = next;
	}

	/** 差分の数。テストと調査用 */
	get patchCount(): number {
		return Object.keys(this.#patches).length;
	}
}
