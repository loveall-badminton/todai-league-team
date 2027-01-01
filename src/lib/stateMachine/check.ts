// 状態遷移の表を点検する(テスト用)。表が増えても、同じ点検を 1 行で当てられるようにする。
// 見つけた問題を文の配列で返すので、テストでは `expect(machineProblems(…)).toEqual([])` と書く。
import type { EventOf, Machine, MachineTable, StateOf } from './machine';

/** 中では状態とイベントを文字列として扱う */
type LooseMachine = {
	name: string;
	states: readonly string[];
	events(state: string): string[];
	targets(state: string, event: string): readonly string[];
};
const loose = <T extends MachineTable<T>>(machine: Machine<T>) =>
	machine as unknown as LooseMachine;

export interface MachineShape<T> {
	/** 初めの状態(DB の行が作られるときの状態など)。ここから行けない状態は問題にする */
	initial: StateOf<T> | readonly StateOf<T>[];
	/** 終わりの状態。どのイベントも受け付けなくてよい */
	terminal?: readonly StateOf<T>[];
	/** 今は使っていないが、DB の値として残している状態。行けなくても問題にしない */
	unused?: readonly StateOf<T>[];
}

/**
 * 行けない状態と、終わりでもないのに行き止まりの状態を挙げる。
 * イベントの書き漏らしは型で確かめる(`expectTypeOf<EventOfMachine<typeof m>>().toEqualTypeOf<E>()`)
 */
export function machineProblems<T extends MachineTable<T>>(
	machine: Machine<T>,
	shape: MachineShape<T>
): string[] {
	const m = loose(machine);
	const problems: string[] = [];
	const initial: readonly string[] =
		typeof shape.initial === 'string' ? [shape.initial] : shape.initial;
	const terminal: readonly string[] = shape.terminal ?? [];
	const unused: readonly string[] = shape.unused ?? [];

	const reached = new Set<string>();
	const queue = [...initial];
	while (queue.length > 0) {
		const state = queue.shift()!;
		if (reached.has(state)) continue;
		reached.add(state);
		for (const event of m.events(state)) queue.push(...m.targets(state, event));
	}
	for (const state of m.states) {
		if (!reached.has(state) && !unused.includes(state)) {
			problems.push(`${m.name}: ${state} には、初めの状態(${initial.join(', ')})から行けない`);
		}
		if (m.events(state).length === 0 && !terminal.includes(state) && !unused.includes(state)) {
			problems.push(`${m.name}: ${state} は終わりの状態ではないのに、どのイベントも受け付けない`);
		}
	}
	return problems;
}

/**
 * 状態を別の表に写すとき(試合の状態 → 種目の状態など)、元の表のどの遷移も、写した先の表で許されるか。
 * project が null を返す状態は写さない。event は、元のイベントを写した先のイベントに直す
 */
export function projectionProblems<F extends MachineTable<F>, T extends MachineTable<T>>(
	from: Machine<F>,
	to: Machine<T>,
	project: (state: StateOf<F>) => StateOf<T> | null,
	event: (fromEvent: EventOf<F>) => EventOf<T>
): string[] {
	const f = loose(from);
	const t = loose(to);
	const problems: string[] = [];
	for (const state of f.states) {
		for (const fromEvent of f.events(state)) {
			for (const target of f.targets(state, fromEvent)) {
				const a = project(state as StateOf<F>);
				const b = project(target as StateOf<F>);
				if (a === null || b === null) continue;
				const toEvent = event(fromEvent as EventOf<F>);
				if (!t.targets(a, toEvent).includes(b)) {
					problems.push(
						`${f.name}: ${state} → ${target}(${fromEvent})を写すと ${t.name}: ${a} → ${b}(${toEvent})になるが、表にない`
					);
				}
			}
		}
	}
	return problems;
}
