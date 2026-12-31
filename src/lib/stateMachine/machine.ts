// 有限状態機械。状態ごとに「受け付けるイベントと、その行き先」を表で書く。
// 表にない組み合わせは起こらない。サーバーでは移れない変更を断るのに、画面ではボタンを出すかどうかに使う。
// 純粋な TypeScript なので、domain からもサーバーからも画面からも読める。
// 画面で今の状態を持つときは MachineState(machineState.svelte.ts)を使う。

/** 状態ごとに、受け付けるイベントと行き先。すべての状態を書く(行き先のない状態は {}) */
export type Transitions<S extends string, E extends string> = {
	readonly [K in S]: { readonly [T in E]?: S };
};

/** 今の状態では受け付けないイベントが来た */
export class TransitionError extends Error {
	constructor(
		message: string,
		readonly machine: string,
		readonly from: string,
		readonly event: string
	) {
		super(message);
		this.name = 'TransitionError';
	}
}

export interface Machine<S extends string, E extends string> {
	readonly name: string;
	/** 行き先。受け付けないなら null */
	next(state: S, event: E): S | null;
	can(state: S, event: E): boolean;
	/** その状態で受け付けるイベント */
	events(state: S): E[];
	/** 行き先を返す。受け付けないなら TransitionError(message は画面にそのまま出る) */
	transition(state: S, event: E, message?: string): S;
}

/**
 * 状態機械を作る。状態とイベントの型は明示する:
 * `defineMachine<LineupStatus, LineupEvent>('lineup', { draft: { submit: 'submitted' }, … })`
 */
export function defineMachine<S extends string, E extends string>(
	name: string,
	transitions: Transitions<S, E>
): Machine<S, E> {
	const next = (state: S, event: E): S | null => transitions[state]?.[event] ?? null;
	return {
		name,
		next,
		can: (state, event) => next(state, event) !== null,
		events: (state) => Object.keys(transitions[state] ?? {}) as E[],
		transition(state, event, message) {
			const to = next(state, event);
			if (to === null) {
				throw new TransitionError(
					message ?? `${name}: ${state} では ${event} を受け付けません`,
					name,
					state,
					event
				);
			}
			return to;
		}
	};
}
