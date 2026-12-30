import type { Machine } from './machine';

interface MachineStateOptions<S extends string, E extends string> {
	/** 移ったあとに呼ぶ($effect の代わりに、移ったときの後始末や記録をここに書く) */
	onTransition?: (to: S, from: S, event: E) => void;
}

/**
 * 画面で今の状態を持つ。current・is()・can() はリアクティブなので、
 * テンプレートや $derived でそのまま読める。状態は send() でしか変わらない
 * (外から読み直したときだけ reset())。
 */
export class MachineState<S extends string, E extends string> {
	#current: S;
	readonly machine: Machine<S, E>;
	#onTransition: MachineStateOptions<S, E>['onTransition'];

	constructor(machine: Machine<S, E>, initial: S, options: MachineStateOptions<S, E> = {}) {
		this.machine = machine;
		this.#current = $state(initial);
		this.#onTransition = options.onTransition;
	}

	get current(): S {
		return this.#current;
	}

	is(...states: S[]): boolean {
		return states.includes(this.#current);
	}

	can(event: E): boolean {
		return this.machine.can(this.#current, event);
	}

	/**
	 * イベントを送る。今の状態で受け付けないなら何もせず false。
	 * 行き先が計算で決まるイベントは、決めた行き先を to に渡す(表にない行き先なら false)
	 */
	send(event: E, to?: S): boolean {
		const from = this.#current;
		const targets = this.machine.targets(from, event);
		const next = to === undefined ? (targets.length === 1 ? targets[0] : null) : to;
		if (next === null || !targets.includes(next)) return false;
		this.#current = next;
		this.#onTransition?.(next, from, event);
		return true;
	}

	/** 表を通さずに状態を置き換える。サーバーから読み直した状態に合わせるときだけ使う */
	reset(state: S): void {
		this.#current = state;
	}
}
