import type { EventOf, Machine, MachineTable, StateOf, TargetsAt } from './machine';

type StateHooks<T> = {
	readonly [K in StateOf<T>]?: {
		/** この状態に入ったとき(ほかの状態から移ってきたときだけ。同じ状態への遷移では呼ばない) */
		enter?: (from: StateOf<T>, event: EventOf<T>) => void;
		/** この状態を出るとき(ほかの状態へ移るときだけ) */
		exit?: (to: StateOf<T>, event: EventOf<T>) => void;
	};
};

interface MachineStateOptions<T> {
	/**
	 * 状態ごとの後始末と準備。$effect の代わりに、タイマーを始める・止めるなどはここに書く。
	 * 初めの状態の enter は呼ばない(サーバーでの描画中に動かないように)。要るなら onMount から始める
	 */
	states?: StateHooks<T>;
	/** 移ったあとに必ず呼ぶ(同じ状態への遷移でも)。移り方を記録するときなどに使う */
	onTransition?: (to: StateOf<T>, from: StateOf<T>, event: EventOf<T>) => void;
}

/** 中では状態とイベントを文字列として扱う(型は send と can の引数で確かめている) */
type LooseMachine = {
	can(state: string, event: string): boolean;
	targets(state: string, event: string): readonly string[];
};

/**
 * 画面で今の状態を持つ。current・is()・can() はリアクティブなので、
 * テンプレートや $derived でそのまま読める。状態は send() でしか変わらない
 * (外から読み直したときだけ reset())。
 */
export class MachineState<T extends MachineTable<T>> {
	#current: StateOf<T>;
	readonly machine: Machine<T>;
	#options: MachineStateOptions<T>;

	constructor(machine: Machine<T>, initial: StateOf<T>, options: MachineStateOptions<T> = {}) {
		this.machine = machine;
		this.#current = $state(initial);
		this.#options = options;
	}

	get current(): StateOf<T> {
		return this.#current;
	}

	is(...states: StateOf<T>[]): boolean {
		return states.includes(this.#current);
	}

	can(event: EventOf<T>): boolean {
		return (this.machine as unknown as LooseMachine).can(this.#current, event);
	}

	/**
	 * イベントを送る。今の状態で受け付けないなら何もせず false。
	 * 行き先が計算で決まるイベントは、決めた行き先を to に渡す(表にない行き先なら false)
	 */
	send<Ev extends EventOf<T>>(event: Ev, to?: TargetsAt<T, StateOf<T>, Ev>): boolean {
		const from = this.#current;
		const targets = (this.machine as unknown as LooseMachine).targets(from, event);
		const next = (
			to === undefined ? (targets.length === 1 ? targets[0] : null) : to
		) as StateOf<T> | null;
		if (next === null || !targets.includes(next)) return false;
		const hooks = this.#options.states;
		const changed = next !== from;
		if (changed) hooks?.[from]?.exit?.(next, event);
		this.#current = next;
		if (changed) hooks?.[next]?.enter?.(from, event);
		this.#options.onTransition?.(next, from, event);
		return true;
	}

	/** 表を通さずに状態を置き換える。サーバーから読み直した状態に合わせるときだけ使う */
	reset(state: StateOf<T>): void {
		this.#current = state;
	}
}
