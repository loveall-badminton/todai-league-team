import { goto } from '$app/navigation';
import { page } from '$app/state';
import * as v from 'valibot';
import { searchParamsToObject } from './searchParams';

type Schema = v.ObjectSchema<v.ObjectEntries, v.ErrorMessage<v.ObjectIssue> | undefined>;

export interface SearchParamsStateOptions {
	/**
	 * 書き換えた検索パラメータ("?filter=done" か "")から移動先を作る。
	 * パスは呼び出し側で resolve() する(`(search) => resolve('/ties') + search`)
	 */
	href: (search: string) => string;
}

/**
 * URL の検索パラメータを schema で読み書きする。
 *
 * - current は page.url から読む。合わない値は、schema の既定値(v.optional の第 2 引数)で読む。
 * - set() は値を検証して URL を書き換える。既定値と同じものは URL から外す。
 *   履歴は増やさず(replace)、スクロールとフォーカスも動かさない。
 */
export class SearchParamsState<const TSchema extends Schema> {
	#schema: TSchema;
	#options: SearchParamsStateOptions;

	constructor(schema: TSchema, options: SearchParamsStateOptions) {
		this.#schema = schema;
		this.#options = options;
	}

	get current(): v.InferOutput<TSchema> {
		const result = v.safeParse(this.#schema, searchParamsToObject(page.url.searchParams));
		return result.success ? result.output : this.#defaults();
	}

	/** 渡した値だけを書き換える。schema に合わなければ何もせず false を返す */
	set(values: Partial<Record<keyof TSchema['entries'], unknown>>): boolean {
		const result = v.safeParse(this.#schema, { ...this.current, ...values });
		if (!result.success) return false;

		// その場で文字列にするだけの作業用なので、リアクティブにしなくてよい
		// eslint-disable-next-line svelte/prefer-svelte-reactivity
		const params = new URLSearchParams(page.url.search);
		const defaults = this.#defaults() as Record<string, unknown>;
		for (const [key, value] of Object.entries(result.output as Record<string, unknown>)) {
			if (value == null || value === defaults[key]) {
				params.delete(key);
			} else if (Array.isArray(value)) {
				params.delete(key);
				for (const item of value) params.append(key, String(item));
			} else {
				// 値が 1 つなら、その場で書き換える(URL のキーの並びを変えない)
				params.set(key, String(value));
			}
		}
		const search = params.size > 0 ? `?${params}` : '';
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- href は呼び出し側で resolve() する
		void goto(this.#options.href(search), { replace: true, reset: false });
		return true;
	}

	#defaults(): v.InferOutput<TSchema> {
		return v.getDefaults(this.#schema) as v.InferOutput<TSchema>;
	}
}
