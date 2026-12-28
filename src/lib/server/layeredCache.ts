import { env, waitUntil } from 'cloudflare:workers';
import * as v from 'valibot';
import { LIVE_BOARD_CHANNEL, type LiveTopic } from '#lib/realtime/channels.ts';
import { partyRoomHeader } from '#lib/server/realtime/partyRoom.ts';
import {
	createJsonCache,
	type CacheKeyPart,
	type JsonCacheOptions,
	type TtlSecondsFor
} from './cache';

/**
 * エッジキャッシュ(PoP ローカル・TTL)の上に LiveBoard DO の
 * グローバルエントリキャッシュ(L2)を重ねた2層キャッシュ。
 *
 * - 読み込み: エッジ → DO → compute(D1)
 * - 書き込み: compute 結果を DO(waitUntil)とエッジの両方へ
 * - 失効: notifyLiveBoard 等のブロードキャストが DO を通過する際、
 *   invalidateOn と交差するトピックのエントリが DO 側で即時失効する。
 *   スコア更新は試合単位で届くため、scopes(依存する試合)を申告したエントリは
 *   その試合の更新でだけ失効する(申告しないエントリは全スコア更新で失効)
 *
 * エッジ層のミスは PoP ごとに独立して起きるが、DO 層が吸収するため
 * D1 への再計算は「失効イベント後の最初の1リクエスト」だけになる。同時に来たリクエストは、
 * DO 層が最初の1件の計算結果を待たせる(entryCacheStore.ts の coalesceWaitMs)。
 * エッジ層の staleness は従来どおり ttlSeconds が上限。
 *
 * エッジ層は失効イベントを受け取らない。更新の通知を受けた読み込みや、取りこぼしを
 * 取り返す読み込み(WebSocket につながった直後など)でエッジの古い値を返すと、次の更新まで
 * 古いままになるので、そういう読み込みは fresh: true でエッジ層を飛ばし、DO 層(即時失効)から読む。
 */

const DO_ENTRY_URL = 'https://live-board.internal/cache/entry';
const DEFAULT_DO_TTL_MS = 30_000;

type Schema = v.BaseSchema<unknown, unknown, v.BaseIssue<unknown>>;

export type LayeredJsonCacheOptions<TSchema extends Schema> = JsonCacheOptions<TSchema> & {
	/** これらのトピックのブロードキャストで DO 層のエントリを失効させる */
	invalidateOn: readonly LiveTopic[];
	/** DO 層エントリの保持上限(失効イベントが来ない場合の安全弁) */
	doTtlMs?: number;
};

/** エントリが依存する対象(例: matchScope(id))。null は全体に依存 */
export type CacheScopes = readonly string[] | null;

const DoEntryHitSchema = v.object({
	ok: v.literal(true),
	data: v.unknown(),
	version: v.number()
});

const DoEntryMissSchema = v.object({
	ok: v.literal(false),
	version: v.number()
});

export function createLayeredJsonCache<TSchema extends Schema>(
	options: LayeredJsonCacheOptions<TSchema>
) {
	type Output = v.InferOutput<TSchema>;
	const edge = createJsonCache(options);
	const doTtlMs = options.doTtlMs ?? DEFAULT_DO_TTL_MS;

	function getLiveBoardStub() {
		try {
			const namespace = env.LIVE_BOARD;
			return namespace ? namespace.getByName(LIVE_BOARD_CHANNEL) : null;
		} catch {
			return null;
		}
	}

	type CacheInput = { parts?: CacheKeyPart[]; args?: unknown };

	async function entryKey(input: CacheInput): Promise<string> {
		const request = await edge.key(input);
		return new URL(request.url).pathname;
	}

	type DoGetResult =
		| { hit: true; value: Output; version: number }
		| { hit: false; version: number }
		| { hit: false; version: null };

	async function getFromDo(key: string): Promise<DoGetResult> {
		const stub = getLiveBoardStub();
		if (!stub) return { hit: false, version: null };
		try {
			const res = await stub.fetch(`${DO_ENTRY_URL}?key=${encodeURIComponent(key)}`, {
				headers: partyRoomHeader(LIVE_BOARD_CHANNEL)
			});
			const raw = await res.json();
			if (!res.ok) {
				const miss = v.safeParse(DoEntryMissSchema, raw);
				return { hit: false, version: miss.success ? miss.output.version : null };
			}
			const body = v.safeParse(DoEntryHitSchema, raw);
			if (!body.success) return { hit: false, version: null };
			const value = v.safeParse(options.schema, body.output.data);
			return value.success
				? { hit: true, value: value.output, version: body.output.version }
				: { hit: false, version: body.output.version };
		} catch {
			return { hit: false, version: null };
		}
	}

	// DO 層エントリ TTL のスキーマ上限(LiveBoard 側 CacheEntryPutSchema の maxValue)
	const DO_TTL_MAX_MS = 300_000;

	// version は GET 時点のものを渡す。計算中に該当する失効が走っていた場合 DO 側が PUT を拒否する
	function putToDo(
		key: string,
		value: Output,
		version: number,
		ttlMs: number,
		scopes: CacheScopes
	): void {
		const stub = getLiveBoardStub();
		if (!stub) return;
		try {
			const task = stub
				.fetch(DO_ENTRY_URL, {
					method: 'PUT',
					headers: { 'content-type': 'application/json', ...partyRoomHeader(LIVE_BOARD_CHANNEL) },
					body: JSON.stringify({
						key,
						data: value,
						ttlMs,
						topics: [...options.invalidateOn],
						scopes: scopes === null ? null : [...scopes],
						version
					})
				})
				.then(() => undefined)
				.catch(() => undefined);
			try {
				waitUntil(task);
			} catch {
				// リクエストコンテキスト外(テスト等)— best-effort のまま流す
			}
		} catch {
			// DO 層への書き込みは best-effort
		}
	}

	type RememberOptions = {
		ttlSecondsFor?: TtlSecondsFor<Output>;
		/** エッジ層を読まずに DO 層 → compute で読む。読んだ値でエッジ層も書き直す */
		fresh?: boolean;
	};

	/**
	 * compute が値と一緒に依存対象(scopes)も返す版。値の中身だけでは依存する試合を
	 * 決められない場合(例: まだ得点の無い試合を含む得点推移)に使う。
	 */
	async function rememberScoped(
		input: CacheInput,
		compute: () => Promise<{ value: Output; scopes: CacheScopes }>,
		rememberOptions?: RememberOptions
	): Promise<Output> {
		if (!rememberOptions?.fresh) {
			const cached = await edge.get(input);
			if (cached.ok && cached.hit) return cached.value;
		}

		const ttlFor = (value: Output) => rememberOptions?.ttlSecondsFor?.(value);

		const key = await entryKey(input);
		const fromDo = await getFromDo(key);
		if (fromDo.hit) {
			await edge.set(fromDo.value, { ...input, ttlSeconds: ttlFor(fromDo.value) });
			return fromDo.value;
		}

		const { value: fresh, scopes } = await compute();
		const ttlSeconds = ttlFor(fresh);
		// version が取れなかった場合(DO 不達など)は古さを検証できないため DO には書かない
		if (fromDo.version !== null) {
			const doTtl = ttlSeconds !== undefined ? Math.min(ttlSeconds * 1000, DO_TTL_MAX_MS) : doTtlMs;
			putToDo(key, fresh, fromDo.version, doTtl, scopes);
		}
		await edge.set(fresh, { ...input, ttlSeconds });
		return fresh;
	}

	async function remember(
		input: CacheInput,
		compute: () => Promise<Output>,
		rememberOptions?: RememberOptions & { scopesFor?: (value: Output) => CacheScopes }
	): Promise<Output> {
		const scopesFor = rememberOptions?.scopesFor;
		return rememberScoped(
			input,
			async () => {
				const value = await compute();
				return { value, scopes: scopesFor ? scopesFor(value) : null };
			},
			rememberOptions
		);
	}

	return { ...edge, remember, rememberScoped };
}
