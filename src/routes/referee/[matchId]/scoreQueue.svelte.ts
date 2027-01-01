import type { LiveTopicPayloadMap } from '#lib/realtime/channels.ts';
import { errorMessage } from '#lib/utils/errorMessage.ts';
import { defineMachine, type Transitions } from '#lib/stateMachine/machine.ts';
import { MachineState } from '#lib/stateMachine/machineState.svelte.ts';
import { PersistedState } from '#lib/utils/persistedState.svelte.ts';
import { PendingScoresSchema, type PendingAction, type PendingScore } from './pendingScores';

/**
 * 審判画面の得点操作を端末に貯めて、古い順に 1 件ずつサーバーへ送る。
 *
 * - 通信が切れても操作は受け付ける。貯めた操作は localStorage に残すので、
 *   ページを読み込み直しても消えない。
 * - 送れなかったら間隔を空けて送り直し続ける(通信が戻ったときはすぐ送る)。
 *   冪等キーと連番は操作ごとに決めてあるので、送り直しても二重には記録されない。
 * - ほかの端末の記録と食い違った・サーバーに断られたときは、残りの操作も
 *   前提の状態が変わって送れないので、まとめて取りやめる(onDropped)。
 */

export type SendResult =
	| { error: string; conflict?: boolean; retryable?: boolean }
	| { scorePayload: LiveTopicPayloadMap['score'] };

export type DropReason =
	{ kind: 'conflict' } | { kind: 'rejected'; error: string } | { kind: 'discarded' };

export type ScoreQueueOptions = {
	/** 保存する localStorage のキー(試合ごと) */
	storageKey: () => string;
	send: (item: PendingScore) => Promise<SendResult>;
	/** 記録できたとき。サーバーの状態に反映する */
	onRecorded: (payload: LiveTopicPayloadMap['score']) => void | Promise<void>;
	/** 貯めた操作を取りやめたとき。サーバーの状態を読み直す */
	onDropped: (dropped: PendingScore[], reason: DropReason) => void | Promise<void>;
	newKey?: () => string;
	now?: () => string;
	retryDelaysMs?: readonly number[];
	/** これより長く送信中なら「送信中」と表示する */
	slowAfterMs?: number;
};

/** sending: 送信中 / waiting: 送れなかったので、送り直しを待っている */
export type QueueStatus = 'idle' | 'sending' | 'waiting';
type QueueEvent = 'send' | 'drain' | 'fail' | 'retry' | 'reset';

/** 送り直しを待っているあいだは送らない。待ちが明けるのは retry(時間・通信の回復・ボタン)だけ */
export const queueMachine = defineMachine('scoreQueue', {
	idle: { send: 'sending', drain: 'idle', reset: 'idle' },
	sending: { send: 'sending', drain: 'idle', fail: 'waiting', reset: 'idle' },
	waiting: { retry: 'idle', reset: 'idle' }
} satisfies Transitions<QueueStatus, QueueEvent>);

const DEFAULT_RETRY_DELAYS_MS = [1000, 2000, 4000, 8000, 15000] as const;
const DEFAULT_SLOW_AFTER_MS = 1500;

function nowIso(): string {
	return new Date().toISOString();
}

export class ScoreQueue {
	#stored: PersistedState<typeof PendingScoresSchema>;
	#status = new MachineState(queueMachine, 'idle');
	#slow = $state(false);
	#failures = $state(0);
	#lastError = $state<string | null>(null);
	#running = false;
	#disposed = false;
	#retryTimer: ReturnType<typeof setTimeout> | undefined;
	#slowTimer: ReturnType<typeof setTimeout> | undefined;
	#options: ScoreQueueOptions;

	constructor(options: ScoreQueueOptions) {
		this.#options = options;
		this.#stored = new PersistedState(options.storageKey, PendingScoresSchema, []);
		if (typeof window !== 'undefined') window.addEventListener('online', this.#onOnline);
	}

	/** まだ記録されていない操作(古い順) */
	get items(): PendingScore[] {
		return this.#stored.current;
	}

	get status(): QueueStatus {
		return this.#status.current;
	}

	/** 続けて送れなかった回数 */
	get failures(): number {
		return this.#failures;
	}

	get lastError(): string | null {
		return this.#lastError;
	}

	/** 画面に状態を出すべきか(すぐ終わる送信では出さない) */
	get showStatus(): boolean {
		return this.items.length > 0 && (this.#status.is('waiting') || this.#slow);
	}

	/** 保存してある操作を読んで、送り始める(onMount から呼ぶ) */
	load(): void {
		this.#stored.load();
		void this.#pump();
	}

	add(action: PendingAction, label: string, observedSeqNo: number): void {
		if (this.#disposed) return;
		const item: PendingScore = {
			key: (this.#options.newKey ?? (() => crypto.randomUUID()))(),
			label,
			observedSeqNo,
			at: (this.#options.now ?? nowIso)(),
			attempted: false,
			action
		};
		this.#write([...this.items, item]);
		void this.#pump();
	}

	/** まだ一度も送っていない最後の操作を、端末から消す。消せたら true */
	removeLast(): boolean {
		const last = this.items.at(-1);
		if (!last || last.attempted) return false;
		this.#write(this.items.slice(0, -1));
		return true;
	}

	/** 送り直しを待っている操作を、今すぐ送る */
	retry(): void {
		if (!this.#status.send('retry')) return;
		clearTimeout(this.#retryTimer);
		void this.#pump();
	}

	/** 貯めた操作をすべて取りやめて、サーバーの状態を読み直す */
	async discard(): Promise<void> {
		const dropped = this.items;
		if (dropped.length === 0) return;
		this.#reset();
		await this.#options.onDropped(dropped, { kind: 'discarded' });
	}

	dispose(): void {
		this.#disposed = true;
		this.#stopTimers();
		if (typeof window !== 'undefined') window.removeEventListener('online', this.#onOnline);
	}

	#onOnline = () => {
		this.retry();
	};

	#write(items: PendingScore[]): void {
		this.#stored.current = items;
	}

	#reset(): void {
		this.#stopTimers();
		this.#write([]);
		this.#status.send('reset');
		this.#failures = 0;
		this.#lastError = null;
	}

	async #pump(): Promise<void> {
		if (this.#running || this.#status.is('waiting') || this.#disposed) return;
		this.#running = true;
		try {
			while (!this.#disposed) {
				const first = this.items[0];
				if (!first) {
					this.#status.send('drain');
					return;
				}
				// 送る前に「送った」と残す。記録されたか分からなくなったものを、手元で消さないように
				const head = first.attempted ? first : { ...first, attempted: true };
				if (head !== first) this.#write([head, ...this.items.slice(1)]);
				const outcome = await this.#sendOnce(head);
				if (this.#disposed) return;
				// 送っているあいだに取りやめられた
				if (this.items[0]?.key !== head.key) continue;

				if ('error' in outcome && outcome.retryable) {
					this.#waitForRetry(outcome.error);
					return;
				}
				this.#failures = 0;
				this.#lastError = null;
				if ('error' in outcome) {
					const dropped = this.items;
					this.#reset();
					await this.#options.onDropped(
						dropped,
						outcome.conflict ? { kind: 'conflict' } : { kind: 'rejected', error: outcome.error }
					);
					return;
				}
				// 記録を画面に反映してから消す(先に消すと、反映までのあいだ点数が戻って見える)
				try {
					await this.#options.onRecorded(outcome.scorePayload);
				} catch {
					// 読み直しに失敗しても、記録はできている
				}
				this.#write(this.items.filter((i) => i.key !== head.key));
			}
		} finally {
			this.#running = false;
		}
	}

	async #sendOnce(item: PendingScore): Promise<SendResult> {
		this.#status.send('send');
		const slowAfter = this.#options.slowAfterMs ?? DEFAULT_SLOW_AFTER_MS;
		this.#slowTimer = setTimeout(() => (this.#slow = true), slowAfter);
		try {
			return await this.#options.send(item);
		} catch (err) {
			// 通信が途切れた・サーバーが 500 を返したなど。記録されたかどうか分からない
			return { error: errorMessage(err, '通信できませんでした'), retryable: true };
		} finally {
			clearTimeout(this.#slowTimer);
			this.#slow = false;
		}
	}

	#waitForRetry(error: string): void {
		this.#failures += 1;
		this.#lastError = error;
		this.#status.send('fail');
		const delays = this.#options.retryDelaysMs ?? DEFAULT_RETRY_DELAYS_MS;
		const delay = delays[Math.min(this.#failures, delays.length) - 1];
		this.#retryTimer = setTimeout(() => this.retry(), delay);
	}

	#stopTimers(): void {
		clearTimeout(this.#retryTimer);
		clearTimeout(this.#slowTimer);
		this.#slow = false;
	}
}
