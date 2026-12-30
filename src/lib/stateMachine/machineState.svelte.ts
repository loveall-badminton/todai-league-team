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

	/** イベントを送る。今の状態で受け付けないなら何もせず false */
	send(event: E): boolean {
		const from = this.#current;
		const to = this.machine.next(from, event);
		if (to === null) return false;
		this.#current = to;
		this.#onTransition?.(to, from, event);
		return true;
	}

	/** 表を通さずに状態を置き換える。サーバーから読み直した状態に合わせるときだけ使う */
	reset(state: S): void {
		this.#current = state;
	}
}
