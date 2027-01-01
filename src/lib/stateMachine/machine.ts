// 有限状態機械。状態ごとに「受け付けるイベントと、その行き先」を表で書く。
// 表にない組み合わせは起こらない。サーバーでは移れない変更を断るのに、画面ではボタンを出すかどうかに使う。
// 純粋な TypeScript なので、domain からもサーバーからも画面からも読める。
// 画面で今の状態を持つときは MachineState(machineState.svelte.ts)を使う。
//
// 表の型はそのまま読み取るので、状態の値が分かっている呼び出しでは型が絞れる:
// `tieMachine.transition('lineup_submitted', 'start')` は 'playing' 型、
// `matchMachine.can(status, 'rally_won')` が true の枝では status が 'playing' 型になる。
// その状態が受け付けないイベントを、状態を決め打ちで書くとコンパイルエラーになる。

/**
 * 状態ごとに、受け付けるイベントと行き先。すべての状態を書く(行き先のない状態は {})。
 * 行き先が計算で決まるイベント(1 点入ったらインターバルか試合終了か、など)は、候補を配列で書く。
 * 状態とイベントの型が別に決まっている(DB の列など)ときは、表に `satisfies Transitions<S, E>` を付けて、
 * 書き漏らした状態や、型にないイベントをコンパイルエラーにする
 */
export type Transitions<S extends string, E extends string> = {
	readonly [K in S]: { readonly [T in E]?: S | readonly S[] };
};

/** 表の形。行き先はどれも表の状態(キー)のどれか */
export type MachineTable<T> = {
	readonly [K in keyof T]: { readonly [event: string]: StateOf<T> | readonly StateOf<T>[] };
};

/** 表の状態 */
export type StateOf<T> = keyof T & string;
/** 表のどこかで受け付けるイベント */
export type EventOf<T> = { [K in keyof T]: keyof T[K] }[keyof T] & string;
/** 状態 K で受け付けるイベント。K が和集合なら、どれかの状態で受け付けるもの */
export type EventsAt<T, K extends StateOf<T>> = K extends unknown ? keyof T[K] & string : never;

type Flatten<X> = X extends readonly (infer Y)[] ? Y : X;
/** 状態 K でイベント Ev を受けたときの行き先の候補 */
export type TargetsAt<T, K extends StateOf<T>, Ev extends string> = K extends unknown
	? Ev extends keyof T[K]
		? Flatten<T[K][Ev]> & StateOf<T>
		: never
	: never;
/** イベント Ev を受け付ける状態 */
export type StatesAccepting<T, Ev extends string> = {
	[K in StateOf<T>]: Ev extends keyof T[K] ? K : never;
}[StateOf<T>];

/** 機械の状態とイベント(`StateOfMachine<typeof tieMachine>` のように、機械から型を取り出す) */
export type StateOfMachine<M> = M extends Machine<infer T> ? StateOf<T> : never;
export type EventOfMachine<M> = M extends Machine<infer T> ? EventOf<T> : never;

/** 今の状態では受け付けないイベントが来た、または計算した行き先が表にない */
export class TransitionError extends Error {
	constructor(
		message: string,
		readonly machine: string,
		readonly from: string,
		readonly event: string,
		readonly to?: string
	) {
		super(message);
		this.name = 'TransitionError';
	}
}

/** 表の外で決めること */
export interface MachineOptions<T> {
	/**
	 * 受け付けないイベントが来たときに、画面に出す言葉(イベントごと)。同じ操作の文言を 1 か所にまとめる。
	 * 呼び出しで message を渡せば、そちらが優先される
	 */
	refusals?: { readonly [Ev in EventOf<T>]?: string };
}

export interface Machine<T extends MachineTable<T>> {
	readonly name: string;
	/** 表のすべての状態 */
	readonly states: readonly StateOf<T>[];
	/** 行き先の候補。受け付けないなら空 */
	targets<K extends StateOf<T>, Ev extends EventsAt<T, K>>(
		state: K,
		event: Ev
	): readonly TargetsAt<T, K, Ev>[];
	/** 行き先(候補が 1 つのイベント用)。受け付けないなら null */
	next<K extends StateOf<T>, Ev extends EventsAt<T, K>>(
		state: K,
		event: Ev
	): TargetsAt<T, K, Ev> | null;
	/** 受け付けるか。true の枝では、state がそのイベントを受け付ける状態に絞れる */
	can<K extends StateOf<T>, Ev extends EventsAt<T, K>>(
		state: K,
		event: Ev
	): state is Extract<K, StatesAccepting<T, Ev>>;
	/** その状態で受け付けるイベント */
	events<K extends StateOf<T>>(state: K): EventsAt<T, K>[];
	/**
	 * 受け付けるか確かめる。受け付けないなら TransitionError。
	 * 行き先が計算で決まるイベントを、計算する前に断るときに使う
	 * (型を絞る asserts にはしない。呼ぶたびに機械の型を書き添えることになるので。絞るなら can() を使う)
	 */
	ensure<K extends StateOf<T>, Ev extends EventsAt<T, K>>(
		state: K,
		event: Ev,
		message?: string
	): void;
	/**
	 * 行き先を返す。受け付けないなら TransitionError。
	 * message(なければ表の refusals、それもなければ決まった文)が画面にそのまま出る
	 */
	transition<K extends StateOf<T>, Ev extends EventsAt<T, K>>(
		state: K,
		event: Ev,
		message?: string
	): TargetsAt<T, K, Ev>;
	/**
	 * 計算した行き先 to が表にあるか確かめて返す。なければ TransitionError。
	 * to は計算した値なので、どの状態でも渡せる。返す値は、確かめた候補の型に絞れている
	 */
	transitionTo<K extends StateOf<T>, Ev extends EventsAt<T, K>>(
		state: K,
		event: Ev,
		to: StateOf<T>,
		message?: string
	): TargetsAt<T, K, Ev>;
}

/**
 * 状態機械を作る。状態・イベント・行き先の型は表から読み取る:
 * `defineMachine('lineup', { draft: { submit: 'submitted' }, … } satisfies Transitions<LineupStatus, LineupEvent>)`
 */
export function defineMachine<const T extends MachineTable<T>>(
	name: string,
	transitions: T,
	options: MachineOptions<T> = {}
): Machine<T> {
	type S = StateOf<T>;
	const table = transitions as unknown as Record<string, Record<string, S | readonly S[]>>;
	const targets = (state: string, event: string): readonly S[] => {
		const to = table[state]?.[event];
		if (to === undefined) return [];
		return typeof to === 'string' ? [to] : (to as readonly S[]);
	};
	const refusals = (options.refusals ?? {}) as Record<string, string | undefined>;
	const refuse = (state: string, event: string, message?: string, to?: string) =>
		new TransitionError(
			message ??
				// 計算した行き先が表にないのは、操作ではなくプログラムの誤りなので、refusals の言葉は使わない
				(to === undefined
					? (refusals[event] ?? `${name}: ${state} では ${event} を受け付けません`)
					: `${name}: ${state} から ${event} で ${to} には移れません`),
			name,
			state,
			event,
			to
		);
	const next = (state: string, event: string): S | null => {
		const list = targets(state, event);
		if (list.length > 1) {
			throw new Error(`${name}: ${state} の ${event} は行き先が複数あるので transitionTo を使う`);
		}
		return list[0] ?? null;
	};
	const machine = {
		name,
		states: Object.keys(table),
		targets,
		next,
		can: (state: string, event: string) => targets(state, event).length > 0,
		events: (state: string) => Object.keys(table[state] ?? {}),
		ensure(state: string, event: string, message?: string) {
			if (targets(state, event).length === 0) throw refuse(state, event, message);
		},
		transition(state: string, event: string, message?: string) {
			const to = next(state, event);
			if (to === null) throw refuse(state, event, message);
			return to;
		},
		transitionTo(state: string, event: string, to: string, message?: string) {
			const list: readonly string[] = targets(state, event);
			if (list.length === 0) throw refuse(state, event, message);
			if (!list.includes(to)) throw refuse(state, event, message, to);
			return to;
		}
	};
	// 実装は文字列で動き、型は表から読み取ったものを付ける
	return machine as unknown as Machine<T>;
}
