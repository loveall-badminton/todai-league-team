/**
 * 審判画面の得点操作を送る。通信が途切れても二重に記録しないことと、
 * 記録されたか分からない操作を審判に見せることを受け持つ。
 *
 * - 操作ごとに冪等キーを作り、表示している状態の連番(observedSeqNo)と一緒に送る。
 *   送り直すときも同じ値を使うので、サーバーで記録済みなら記録済みの結果が返る。
 * - 送れなかった操作は「未送信」として残し、間隔を空けて自動で送り直す。
 *   送り直しきれなかったら、審判が「再送」か「取りやめ」を選ぶ。
 * - 未送信の操作があるあいだは次の操作を受け付けない(順番が入れ替わらないように)。
 */

export type ActionMeta = { idempotencyKey: string; observedSeqNo: number };

/** サーバーの得点操作の結果。retryable は「記録されたか分からない」失敗 */
export type SendOutcome =
	{ error: string; conflict?: boolean; retryable?: boolean } | { scorePayload: unknown };

export type PendingSend = {
	label: string;
	/** sending: 送信中 / waiting: 送れなかったので、送り直しを待っている */
	status: 'sending' | 'waiting';
	attempts: number;
	lastError: string | null;
	/** 自動で送り直すのをやめたら true(あとは審判が選ぶ) */
	gaveUp: boolean;
};

export type ScoreSenderOptions<T extends SendOutcome> = {
	getObservedSeqNo: () => number;
	/** 記録できた・はっきり断られたときに呼ぶ */
	onResult: (outcome: T) => void | Promise<void>;
	/** 審判が未送信の操作を取りやめたときに呼ぶ(サーバーの状態を読み直す) */
	onDiscard: () => void | Promise<void>;
	newKey?: () => string;
	retryDelaysMs?: readonly number[];
	/** これより長く送信中なら「送信中」と表示する */
	slowAfterMs?: number;
};

const DEFAULT_RETRY_DELAYS_MS = [1000, 2000, 4000, 8000, 15000] as const;
const DEFAULT_SLOW_AFTER_MS = 1500;

export class ScoreSender<T extends SendOutcome = SendOutcome> {
	#pending = $state<PendingSend | null>(null);
	#slow = $state(false);
	#run: (() => Promise<T>) | null = null;
	#retryTimer: ReturnType<typeof setTimeout> | undefined;
	#slowTimer: ReturnType<typeof setTimeout> | undefined;
	#options: ScoreSenderOptions<T>;

	constructor(options: ScoreSenderOptions<T>) {
		this.#options = options;
	}

	/** 送信中か未送信の操作 */
	get pending(): PendingSend | null {
		return this.#pending;
	}

	/** 次の操作を受け付けないあいだ true */
	get busy(): boolean {
		return this.#pending !== null;
	}

	/** 画面に状態を出すべきか(すぐ終わる送信では出さない) */
	get showStatus(): boolean {
		return this.#pending !== null && (this.#pending.status === 'waiting' || this.#slow);
	}

	async send(label: string, request: (meta: ActionMeta) => Promise<T>): Promise<void> {
		if (this.#pending) return;
		const meta: ActionMeta = {
			idempotencyKey: (this.#options.newKey ?? (() => crypto.randomUUID()))(),
			observedSeqNo: this.#options.getObservedSeqNo()
		};
		this.#run = () => request(meta);
		this.#pending = { label, status: 'sending', attempts: 0, lastError: null, gaveUp: false };
		await this.#attempt();
	}

	/** 未送信の操作を今すぐ送り直す */
	async retry(): Promise<void> {
		if (this.#pending?.status !== 'waiting') return;
		await this.#attempt();
	}

	/** 未送信の操作を取りやめて、サーバーの状態を読み直す */
	async discard(): Promise<void> {
		if (!this.#pending) return;
		this.#clear();
		await this.#options.onDiscard();
	}

	dispose(): void {
		this.#stopTimers();
		this.#run = null;
		if (typeof window !== 'undefined') window.removeEventListener('online', this.#onOnline);
	}

	#onOnline = () => {
		void this.retry();
	};

	async #attempt(): Promise<void> {
		const run = this.#run;
		const pending = this.#pending;
		if (!run || !pending) return;
		this.#stopTimers();
		this.#pending = { ...pending, status: 'sending', attempts: pending.attempts + 1 };
		const slowAfter = this.#options.slowAfterMs ?? DEFAULT_SLOW_AFTER_MS;
		this.#slowTimer = setTimeout(() => (this.#slow = true), slowAfter);

		let outcome: T | { error: string; retryable: true };
		try {
			outcome = await run();
		} catch (err) {
			// 通信が途切れた・サーバーが 500 を返したなど。記録されたかどうか分からない
			outcome = { error: errorMessage(err), retryable: true };
		} finally {
			clearTimeout(this.#slowTimer);
			this.#slow = false;
		}
		// 待っているあいだに取りやめられた
		if (this.#run !== run) return;

		if ('error' in outcome && outcome.retryable) {
			this.#waitForRetry(outcome.error);
			return;
		}
		this.#clear();
		await this.#options.onResult(outcome as T);
	}

	#waitForRetry(error: string): void {
		const pending = this.#pending!;
		const delays = this.#options.retryDelaysMs ?? DEFAULT_RETRY_DELAYS_MS;
		const delay = delays[pending.attempts - 1];
		this.#pending = {
			...pending,
			status: 'waiting',
			lastError: error,
			gaveUp: delay === undefined
		};
		if (delay !== undefined) {
			this.#retryTimer = setTimeout(() => void this.#attempt(), delay);
		}
		if (typeof window !== 'undefined') {
			window.removeEventListener('online', this.#onOnline);
			window.addEventListener('online', this.#onOnline, { once: true });
		}
	}

	#clear(): void {
		this.#stopTimers();
		this.#run = null;
		this.#pending = null;
		if (typeof window !== 'undefined') window.removeEventListener('online', this.#onOnline);
	}

	#stopTimers(): void {
		clearTimeout(this.#retryTimer);
		clearTimeout(this.#slowTimer);
		this.#slow = false;
	}
}

function errorMessage(err: unknown): string {
	if (typeof err === 'object' && err !== null && 'body' in err) {
		const body = (err as { body: unknown }).body;
		if (typeof body === 'object' && body !== null && 'message' in body) {
			return String((body as { message: unknown }).message);
		}
	}
	if (err instanceof Error && err.message) return err.message;
	return '通信できませんでした';
}
