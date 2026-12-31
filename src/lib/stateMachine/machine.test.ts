import { describe, expect, it } from 'vitest';
import { TransitionError, defineMachine } from './machine';

type Light = 'red' | 'green' | 'yellow' | 'off';
type LightEvent = 'next' | 'power';

const light = defineMachine<Light, LightEvent>('light', {
	red: { next: 'green', power: 'off' },
	green: { next: 'yellow', power: 'off' },
	yellow: { next: 'red', power: 'off' },
	off: { power: 'red' }
});

describe('defineMachine', () => {
	it('follows the table', () => {
		expect(light.next('red', 'next')).toBe('green');
		expect(light.next('off', 'power')).toBe('red');
		expect(light.can('green', 'power')).toBe(true);
	});

	it('refuses an event the state does not take', () => {
		expect(light.next('off', 'next')).toBeNull();
		expect(light.can('off', 'next')).toBe(false);
	});

	it('lists the events a state takes', () => {
		expect(light.events('red')).toEqual(['next', 'power']);
		expect(light.events('off')).toEqual(['power']);
	});

	it('throws a TransitionError with the given message', () => {
		expect(light.transition('yellow', 'next')).toBe('red');
		const error = (() => {
			try {
				light.transition('off', 'next', '消えている信号は進められません');
			} catch (e) {
				return e;
			}
		})();
		expect(error).toBeInstanceOf(TransitionError);
		expect(error).toMatchObject({
			message: '消えている信号は進められません',
			machine: 'light',
			from: 'off',
			event: 'next'
		});
		expect(() => light.transition('off', 'next')).toThrow('light: off では next を受け付けません');
	});
});
