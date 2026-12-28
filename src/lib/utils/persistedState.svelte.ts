import { browser } from '$app/env';
import { createSubscriber } from 'svelte/reactivity';
import * as v from 'valibot';
import {
	loadJsonFromLocalStorage,
	removeLocalStorageItem,
	saveJsonToLocalStorage
} from './localStorage';

export interface PersistedStateOptions<T> {
	/** ほかのタブで値が変わったときに呼ぶ。呼ぶ前に、このタブの current も変わっている */
	onExternalChange?: (value: T) => void;
}

/**
 * 端末の localStorage に保存する値。schema に合わない保存値は初期値として扱う。
 *
 * - サーバーと最初の描画では初期値を返す。保存した値は load() で読む(onMount から呼ぶ)。
 *   描画の途中で読むと、サーバーの HTML と食い違うため。
 * - current に書くと保存する。reset() は保存を消して初期値に戻す。
 * - current を読んでいる間は、ほかのタブでの変更にも追従する(storage イベント)。
 * - key は関数でもよい(試合ごとに分けるときなど)。
 */
export class PersistedState<const TSchema extends v.GenericSchema> {
	#key: () => string;
	#schema: TSchema;
	#initial: v.InferOutput<TSchema>;
	#options: PersistedStateOptions<v.InferOutput<TSchema>>;
	#value: v.InferOutput<TSchema> = $state.raw() as v.InferOutput<TSchema>;
	#subscribe = createSubscriber(() => {
		if (!browser) return;
		const onStorage = (event: StorageEvent) => {
			if (event.storageArea !== localStorage || event.key !== this.#key()) return;
			this.#value = this.#parse(event.newValue);
			this.#options.onExternalChange?.(this.#value);
		};
		window.addEventListener('storage', onStorage);
		return () => window.removeEventListener('storage', onStorage);
	});

	constructor(
		key: string | (() => string),
		schema: TSchema,
		initial: v.InferOutput<TSchema>,
		options: PersistedStateOptions<v.InferOutput<TSchema>> = {}
	) {
		this.#key = typeof key === 'string' ? () => key : key;
		this.#schema = schema;
		this.#initial = initial;
		this.#options = options;
		this.#value = initial;
	}

	get current(): v.InferOutput<TSchema> {
		this.#subscribe();
		return this.#value;
	}

	set current(value: v.InferOutput<TSchema>) {
		this.#value = value;
		saveJsonToLocalStorage(this.#key(), this.#schema, value);
	}

	/** 保存してある値を読む。無いか schema に合わなければ初期値 */
	load(): void {
		this.#value = loadJsonFromLocalStorage(this.#key(), this.#schema) ?? this.#initial;
	}

	/** 保存を消して初期値に戻す */
	reset(): void {
		this.#value = this.#initial;
		removeLocalStorageItem(this.#key());
	}

	#parse(raw: string | null): v.InferOutput<TSchema> {
		if (raw === null) return this.#initial;
		try {
			const result = v.safeParse(this.#schema, JSON.parse(raw));
			return result.success ? result.output : this.#initial;
		} catch {
			return this.#initial;
		}
	}
}
