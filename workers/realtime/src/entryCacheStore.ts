import * as v from 'valibot';
import { matchScope } from '../../../src/lib/realtime/cacheScopes.ts';
import type { LiveTopic, LiveUpdatedMessage } from '../../../src/lib/realtime/channels.ts';

/**
 * LiveBoard DO が持つ汎用エントリキャッシュ(L2)の本体。
 *
 * 以前は broadcast のたびに全体の epoch を進めていたため、1点入るごとに
 * 無関係なエントリ(進行表・他の対抗戦)まで全部失効し、計算中の PUT も全部 409 になっていた。
 * ここでは「トピック × 対象(スコープ)」単位で失効を記録する。
 *
 * - version: 失効のたびに +1 される単調増加カウンタ。GET はその時点の version を返し、
 *   PUT はその値をエントリの version として保存する(=計算開始時点)。
 * - marks: 失効を記録したトークン → 失効時の version。
 *     `${topic}`            対象指定なしの失効。その topic を持つ全エントリが対象
 *     `${topic}#${scope}`   対象指定ありの失効。そのスコープを申告したエントリが対象
 *     `${topic}@scoped`     対象指定ありの失効が1回でもあったこと。スコープを申告していない
 *                           (=全体に依存する)エントリはこれでも失効する
 * - エントリは「計算開始後(version より後)に、自分に該当する失効があった」なら古いとみなす。
 *   これで PUT 時の検証(計算中に失効が走ったら拒否)と GET 時の検証を同じ規則で行える。
 *
 * DO ランタイムに依存しないよう storage と時計は外から受け取り、通常の vitest でテストする。
 */

export type EntryCacheStorage = {
	get<T>(key: string): Promise<T | undefined>;
	put<T>(key: string, value: T): Promise<void>;
	delete(key: string): Promise<boolean>;
};

export type TopicInvalidation = {
	topic: LiveTopic | string;
	/** null = 対象指定なし(その topic の全エントリを失効) */
	scopes: readonly string[] | null;
};

export type StoredEntry = {
	data: unknown;
	expiresAt: number;
	topics: string[];
	/** null = 全体に依存(対象指定ありの失効でも失効する) */
	scopes: string[] | null;
	/** 計算開始時点(GET 時)の version */
	version: number;
};

type Mark = { v: number; at: number };

export type InvalidationLog = {
	version: number;
	/** これより前の version で計算されたエントリは古いとみなす(marks の刈り込み用) */
	floor: number;
	marks: Record<string, Mark>;
};

export const ENTRY_KEY_PREFIX = 'cache-entry:';
export const LOG_KEY = 'cache-invalidation-log';
/** エントリ TTL の上限(5分)+計算時間の余裕。これより古い失効記録は floor に畳む */
export const MARK_RETENTION_MS = 10 * 60_000;

const SCOPED_ANY = '@scoped';

export function emptyLog(): InvalidationLog {
	return { version: 0, floor: 0, marks: {} };
}

function markAfter(log: InvalidationLog, token: string, version: number): boolean {
	const mark = log.marks[token];
	return mark !== undefined && mark.v > version;
}

/**
 * version 時点から計算を始めたエントリ(topics, scopes)が、その後の失効で古くなったか。
 */
export function isInvalidatedSince(
	log: InvalidationLog,
	topics: readonly string[],
	scopes: readonly string[] | null,
	version: number
): boolean {
	if (version < log.floor) return true;
	for (const topic of topics) {
		if (markAfter(log, topic, version)) return true;
		if (scopes === null) {
			if (markAfter(log, topic + SCOPED_ANY, version)) return true;
		} else {
			for (const scope of scopes) {
				if (markAfter(log, `${topic}#${scope}`, version)) return true;
			}
		}
	}
	return false;
}

export function isEntryStale(entry: StoredEntry, log: InvalidationLog, now: number): boolean {
	if (typeof entry.version !== 'number') return true; // 旧形式(epoch)のエントリ
	if (entry.expiresAt <= now) return true;
	return isInvalidatedSince(log, entry.topics, entry.scopes ?? null, entry.version);
}

/** 失効を記録した新しいログを返す(引数は変更しない) */
export function applyInvalidations(
	log: InvalidationLog,
	invalidations: readonly TopicInvalidation[],
	now: number
): InvalidationLog {
	if (invalidations.length === 0) return log;
	const version = log.version + 1;
	const marks: Record<string, Mark> = {};
	let floor = log.floor;
	for (const [token, mark] of Object.entries(log.marks)) {
		if (now - mark.at > MARK_RETENTION_MS) {
			floor = Math.max(floor, mark.v);
		} else {
			marks[token] = mark;
		}
	}
	const stamp: Mark = { v: version, at: now };
	for (const { topic, scopes } of invalidations) {
		if (scopes === null) {
			marks[topic] = stamp;
		} else {
			marks[topic + SCOPED_ANY] = stamp;
			for (const scope of scopes) marks[`${topic}#${scope}`] = stamp;
		}
	}
	return { version, floor, marks };
}

/**
 * broadcast メッセージから失効対象を決める。
 * スコア更新(data.score.state.matchId あり)だけを試合単位に絞る。
 * それ以外(schedule / standings / finals、data なしの score)は安全側に倒して全体失効。
 */
export function invalidationsForMessage(message: LiveUpdatedMessage): TopicInvalidation[] {
	return message.topics.map((topic) => {
		if (topic === 'score') {
			const matchId = message.data?.score?.state.matchId;
			if (matchId) return { topic, scopes: [matchScope(matchId)] };
		}
		return { topic, scopes: null };
	});
}

export type EntryGetResult =
	{ hit: true; data: unknown; version: number } | { hit: false; version: number };

export type EntryPutInput = {
	key: string;
	data: unknown;
	ttlMs: number;
	topics: string[];
	scopes: string[] | null;
	version: number;
};

/**
 * 同じキーの計算を待つ上限。失効の直後は、通知を受けた画面がいっせいに読みに来る。
 * 最初の 1 件に計算を任せ、続く読み込みはその保存(PUT)をこの時間まで待つ。
 * 計算した側が失敗して保存が来なければ、待った側は自分で計算する。
 */
export const DEFAULT_COALESCE_WAIT_MS = 2_000;

type PendingCompute = { startedAt: number; done: Promise<void>; resolve: () => void };

export type EntryCacheStoreOptions = {
	/** 0 なら待たない(読み込みごとに計算させる) */
	coalesceWaitMs?: number;
};

export class EntryCacheStore {
	private entries = new Map<string, StoredEntry>();
	private log: InvalidationLog | null = null;
	private loading: Promise<InvalidationLog> | null = null;
	/** 計算を任せたキー。保存(PUT)が来るか、coalesceWaitMs たつまで */
	private pending = new Map<string, PendingCompute>();

	constructor(
		private readonly storage: EntryCacheStorage,
		private readonly now: () => number = Date.now,
		private readonly onError: (message: string, err: unknown) => void = (message, err) =>
			console.error(message, err),
		private readonly options: EntryCacheStoreOptions = {}
	) {}

	private get coalesceWaitMs(): number {
		return this.options.coalesceWaitMs ?? DEFAULT_COALESCE_WAIT_MS;
	}

	private async getLog(): Promise<InvalidationLog> {
		if (this.log) return this.log;
		this.loading ??= this.storage.get<InvalidationLog>(LOG_KEY).then((stored) => {
			// 読み込み中に invalidate が先に走った場合はそちらを優先
			this.log ??= isValidLog(stored) ? stored : emptyLog();
			return this.log;
		});
		return this.loading;
	}

	/**
	 * ミスしたとき、同じキーをほかの読み込みが計算中なら、その保存を一度だけ待って読み直す。
	 * 誰も計算していなければ、この読み込みに計算を任せる(ミスを返す)。
	 */
	async get(key: string, mayWait = true): Promise<EntryGetResult> {
		const result = await this.lookup(key);
		if (result.hit || this.coalesceWaitMs <= 0) return result;
		const pending = this.pending.get(key);
		if (pending && this.now() - pending.startedAt < this.coalesceWaitMs) {
			if (!mayWait) return result;
			await waitAtMost(pending.done, this.coalesceWaitMs);
			return this.get(key, false);
		}
		let resolve!: () => void;
		const done = new Promise<void>((r) => (resolve = r));
		this.pending.set(key, { startedAt: this.now(), done, resolve });
		return result;
	}

	private settle(key: string) {
		this.pending.get(key)?.resolve();
		this.pending.delete(key);
	}

	private async lookup(key: string): Promise<EntryGetResult> {
		const log = await this.getLog();
		let entry = this.entries.get(key) ?? null;
		if (!entry) {
			const stored = await this.storage.get<StoredEntry>(ENTRY_KEY_PREFIX + key);
			// 読んでいる間に PUT が来たら、そちらが新しい
			entry = this.entries.get(key) ?? stored ?? null;
			if (entry) this.entries.set(key, entry);
		}
		const current = this.log ?? log;
		if (!entry || isEntryStale(entry, current, this.now())) {
			if (entry) this.drop(key);
			return { hit: false, version: current.version };
		}
		return { hit: true, data: entry.data, version: current.version };
	}

	/** 計算開始後に該当する失効があった場合は保存せず 'stale' を返す */
	async put(input: EntryPutInput): Promise<'stored' | 'stale'> {
		const log = await this.getLog();
		const current = this.log ?? log;
		if (
			input.version > current.version ||
			isInvalidatedSince(current, input.topics, input.scopes, input.version)
		) {
			// 待っている読み込みは起こす。読み直してミスなら、そのうち 1 件が計算し直す
			this.settle(input.key);
			return 'stale';
		}
		const entry: StoredEntry = {
			data: input.data,
			expiresAt: this.now() + input.ttlMs,
			topics: input.topics,
			scopes: input.scopes,
			version: input.version
		};
		this.entries.set(input.key, entry);
		this.settle(input.key);
		this.storage
			.put(ENTRY_KEY_PREFIX + input.key, entry)
			.catch((err) => this.onError('LiveBoard: failed to persist cache entry ' + input.key, err));
		return 'stored';
	}

	async invalidate(invalidations: readonly TopicInvalidation[]): Promise<void> {
		if (invalidations.length === 0) return;
		const log = await this.getLog();
		const now = this.now();
		this.log = applyInvalidations(this.log ?? log, invalidations, now);
		this.storage
			.put(LOG_KEY, this.log)
			.catch((err) => this.onError('LiveBoard: failed to persist invalidation log', err));
		// メモリ上の該当エントリは即座に捨てる(storage 側は GET 時に判定して削除)
		for (const [key, entry] of this.entries) {
			if (isEntryStale(entry, this.log, now)) this.entries.delete(key);
		}
	}

	private drop(key: string) {
		this.entries.delete(key);
		this.storage
			.delete(ENTRY_KEY_PREFIX + key)
			.catch((err) => this.onError('LiveBoard: failed to delete stale cache entry ' + key, err));
	}
}

const CacheEntryPutSchema = v.object({
	key: v.pipe(v.string(), v.nonEmpty()),
	data: v.unknown(),
	ttlMs: v.pipe(v.number(), v.minValue(1_000), v.maxValue(300_000)),
	topics: v.array(v.string()),
	// エントリが依存する対象(例: match:<id>)。null/省略は全体に依存
	scopes: v.optional(v.nullable(v.array(v.string())), null),
	// GET 時点の version。その後に該当する失効が走っていたら PUT を拒否し、古い計算結果の混入を防ぐ
	version: v.number()
});

/**
 * LiveBoard の `/cache/entry` エンドポイント(GET: 取得 / PUT: 保存)。
 * 対象外のメソッドは null を返す(呼び出し側で 404 にする)。
 */
export async function handleEntryCacheRequest(
	store: EntryCacheStore,
	request: Request
): Promise<Response | null> {
	if (request.method === 'GET') {
		const key = new URL(request.url).searchParams.get('key');
		if (!key) return Response.json({ ok: false, error: 'key required' }, { status: 400 });
		const result = await store.get(key);
		if (!result.hit) return Response.json({ ok: false, version: result.version }, { status: 404 });
		return Response.json({ ok: true, data: result.data, version: result.version });
	}

	if (request.method === 'PUT') {
		let raw: unknown;
		try {
			raw = await request.json();
		} catch {
			return Response.json({ ok: false, error: 'invalid json' }, { status: 400 });
		}
		const parsed = v.safeParse(CacheEntryPutSchema, raw);
		if (!parsed.success) {
			return Response.json({ ok: false, error: 'invalid payload' }, { status: 400 });
		}
		const outcome = await store.put(parsed.output);
		if (outcome === 'stale') {
			// 計算開始後に該当する失効が走った(=計算結果が古い可能性がある)ため受け入れない
			return Response.json({ ok: false, error: 'stale version' }, { status: 409 });
		}
		return Response.json({ ok: true });
	}

	return null;
}

function isValidLog(value: unknown): value is InvalidationLog {
	if (!value || typeof value !== 'object') return false;
	const log = value as Partial<InvalidationLog>;
	return (
		typeof log.version === 'number' &&
		typeof log.floor === 'number' &&
		!!log.marks &&
		typeof log.marks === 'object'
	);
}

/** promise が片づくか ms たつまで待つ。どちらで終わったかは問わない */
function waitAtMost(promise: Promise<void>, ms: number): Promise<void> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const timeout = new Promise<void>((resolve) => (timer = setTimeout(resolve, ms)));
	return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}
