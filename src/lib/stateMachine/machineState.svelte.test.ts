import { describe, expect, it, vi } from 'vitest';
import { defineMachine, type Transitions } from './machine';
import { MachineState } from './machineState.svelte';

type Door = 'closed' | 'open' | 'locked';
type DoorEvent = 'open' | 'close' | 'lock' | 'unlock';

const door = defineMachine('door', {
	closed: { open: 'open', lock: 'locked' },
	open: { close: 'closed' },
	locked: { unlock: 'closed' }
} satisfies Transitions<Door, DoorEvent>);

describe('MachineState', () => {
	it('moves only along the table and tells who listens', () => {
		const onTransition = vi.fn();
		const state = new MachineState(door, 'closed', { onTransition });

		expect(state.send('lock')).toBe(true);
		expect(state.current).toBe('locked');
		expect(onTransition).toHaveBeenCalledWith('locked', 'closed', 'lock');

		// 鍵がかかったドアは開かない
		expect(state.send('open')).toBe(false);
		expect(state.current).toBe('locked');
		expect(onTransition).toHaveBeenCalledTimes(1);
	});

	it('is reactive: $derived values follow send() and reset()', () => {
		const state = new MachineState(door, 'closed');
		class View {
			canOpen = $derived(state.can('open'));
			shut = $derived(state.is('closed', 'locked'));
		}
		const view = new View();

		expect(view.canOpen).toBe(true);
		state.send('open');
		expect(view.canOpen).toBe(false);
		expect(view.shut).toBe(false);

		state.reset('locked');
		expect(state.current).toBe('locked');
		expect(view.shut).toBe(true);
	});

	it('takes the computed target for an event with several', () => {
		type Light = 'off' | 'dim' | 'bright';
		const light = defineMachine('light', {
			off: { turn: ['dim', 'bright'] },
			dim: { turn: 'off' },
			bright: { turn: 'off' }
		} satisfies Transitions<Light, 'turn'>);
		const state = new MachineState(light, 'off');
		// 候補が複数あるのに行き先を渡さないと、動かない
		expect(state.send('turn')).toBe(false);
		expect(state.send('turn', 'bright')).toBe(true);
		expect(state.current).toBe('bright');
		// 表にない行き先は断る
		expect(state.send('turn', 'dim')).toBe(false);
	});

	it('calls enter and exit only when the state really changes', () => {
		const calls: string[] = [];
		const counter = defineMachine('counter', {
			idle: { start: 'running' },
			running: { tick: 'running', stop: 'idle' }
		});
		const state = new MachineState(counter, 'idle', {
			states: {
				idle: { exit: (to) => calls.push(`exit idle → ${to}`) },
				running: {
					enter: (from) => calls.push(`enter running ← ${from}`),
					exit: () => calls.push('exit running')
				}
			},
			onTransition: (to, from) => calls.push(`${from} → ${to}`)
		});

		state.send('start');
		// 同じ状態への遷移では、enter と exit を呼ばない(onTransition は呼ぶ)
		state.send('tick');
		state.send('stop');
		expect(calls).toEqual([
			'exit idle → running',
			'enter running ← idle',
			'idle → running',
			'running → running',
			'exit running',
			'running → idle'
		]);
	});

	it('does not run enter for the initial state on creation', () => {
		const enter = vi.fn();
		new MachineState(door, 'closed', { states: { closed: { enter } } });
		expect(enter).not.toHaveBeenCalled();
	});
});
