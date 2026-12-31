// 有限状態機械。状態ごとに「受け付けるイベントと、その行き先」を表で書く。
// 表にない組み合わせは起こらない。サーバーでは移れない変更を断るのに、画面ではボタンを出すかどうかに使う。
// 純粋な TypeScript なので、domain からもサーバーからも画面からも読める。
// 画面で今の状態を持つときは MachineState(machineState.svelte.ts)を使う。

/**
 * 状態ごとに、受け付けるイベントと行き先。すべての状態を書く(行き先のない状態は {})。
 * 行き先が計算で決まるイベント(1 点入ったらインターバルか試合終了か、など)は、候補を配列で書く
 */
export type Transitions<S extends string, E extends string> = {
	readonly [K in S]: { readonly [T in E]?: S | readonly S[] };
};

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

export interface Machine<S extends string, E extends string> {
	readonly name: string;
	/** 行き先の候補。受け付けないなら空 */
	targets(state: S, event: E): readonly S[];
	/** 行き先(候補が 1 つのイベント用)。受け付けないなら null */
	next(state: S, event: E): S | null;
	can(state: S, event: E): boolean;
	/** その状態で受け付けるイベント */
	events(state: S): E[];
	/** 行き先を返す。受け付けないなら TransitionError(message は画面にそのまま出る) */
	transition(state: S, event: E, message?: string): S;
	/** 計算した行き先 to が表にあるか確かめて返す。なければ TransitionError */
	transitionTo(state: S, event: E, to: S, message?: string): S;
}

/**
 * 状態機械を作る。状態とイベントの型は明示する:
 * `defineMachine<LineupStatus, LineupEvent>('lineup', { draft: { submit: 'submitted' }, … })`
 */
export function defineMachine<S extends string, E extends string>(
	name: string,
	transitions: Transitions<S, E>
): Machine<S, E> {
	const targets = (state: S, event: E): readonly S[] => {
		const to = transitions[state]?.[event];
		if (to === undefined) return [];
		return typeof to === 'string' ? [to as S] : (to as readonly S[]);
	};
	const refuse = (state: S, event: E, message?: string, to?: S) =>
		new TransitionError(
			message ??
				(to === undefined
					? `${name}: ${state} では ${event} を受け付けません`
					: `${name}: ${state} から ${event} で ${to} には移れません`),
			name,
			state,
			event,
			to
		);
	const next = (state: S, event: E): S | null => {
		const list = targets(state, event);
		if (list.length > 1) {
			throw new Error(`${name}: ${state} の ${event} は行き先が複数あるので transitionTo を使う`);
		}
		return list[0] ?? null;
	};
	return {
		name,
		targets,
		next,
		can: (state, event) => targets(state, event).length > 0,
		events: (state) => Object.keys(transitions[state] ?? {}) as E[],
		transition(state, event, message) {
			const to = next(state, event);
			if (to === null) throw refuse(state, event, message);
			return to;
		},
		transitionTo(state, event, to, message) {
			const list = targets(state, event);
			if (list.length === 0) throw refuse(state, event, message);
			if (!list.includes(to)) throw refuse(state, event, message, to);
			return to;
		}
	};
}
