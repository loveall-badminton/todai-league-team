import { describe, expect, it, vi } from 'vitest';
import { defineMachine } from './machine';
import { MachineState } from './machineState.svelte';

type Door = 'closed' | 'open' | 'locked';
type DoorEvent = 'open' | 'close' | 'lock' | 'unlock';

const door = defineMachine<Door, DoorEvent>('door', {
	closed: { open: 'open', lock: 'locked' },
	open: { close: 'closed' },
	locked: { unlock: 'closed' }
});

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
});
