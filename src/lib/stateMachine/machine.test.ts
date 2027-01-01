import { describe, expect, expectTypeOf, it } from 'vitest';
import { TransitionError, defineMachine, type Transitions } from './machine';

type Light = 'red' | 'green' | 'yellow' | 'off';
type LightEvent = 'next' | 'power';

const light = defineMachine('light', {
	red: { next: 'green', power: 'off' },
	green: { next: 'yellow', power: 'off' },
	yellow: { next: 'red', power: 'off' },
	off: { power: 'red' }
} satisfies Transitions<Light, LightEvent>);

// 状態を決め打ちせずに渡す(DB から読んだ値と同じく、型は和集合)
const anyLight = (state: Light): Light => state;

type Game = 'playing' | 'interval' | 'finished';
const game = defineMachine('game', {
	playing: { point: ['playing', 'interval', 'finished'] },
	interval: { resume: 'playing' },
	finished: {}
} satisfies Transitions<Game, 'point' | 'resume'>);
const anyGame = (state: Game): Game => state;

describe('defineMachine', () => {
	it('follows the table', () => {
		expect(light.next('red', 'next')).toBe('green');
		expect(light.next('off', 'power')).toBe('red');
		expect(light.can('green', 'power')).toBe(true);
	});

	it('refuses an event the state does not take', () => {
		expect(light.next(anyLight('off'), 'next')).toBeNull();
		expect(light.can(anyLight('off'), 'next')).toBe(false);
	});

	it('lists the events a state takes', () => {
		expect(light.events('red')).toEqual(['next', 'power']);
		expect(light.events('off')).toEqual(['power']);
	});

	it('throws a TransitionError with the given message', () => {
		expect(light.transition('yellow', 'next')).toBe('red');
		const error = (() => {
			try {
				light.transition(anyLight('off'), 'next', '消えている信号は進められません');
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
		expect(() => light.transition(anyLight('off'), 'next')).toThrow(
			'light: off では next を受け付けません'
		);
	});
});

describe('events whose target is computed', () => {
	it('lists the candidates and accepts a computed target among them', () => {
		expect(game.targets('playing', 'point')).toEqual(['playing', 'interval', 'finished']);
		expect(game.transitionTo('playing', 'point', 'interval')).toBe('interval');
		expect(game.transitionTo('interval', 'resume', 'playing')).toBe('playing');
	});

	it('refuses a computed target outside the table', () => {
		expect(() => game.transitionTo('interval', 'resume', 'finished')).toThrow(
			'game: interval から resume で finished には移れません'
		);
		expect(() => game.transitionTo(anyGame('finished'), 'point', 'playing')).toThrow(
			'game: finished では point を受け付けません'
		);
	});

	it('asks for transitionTo when there is more than one target', () => {
		expect(() => game.next('playing', 'point')).toThrow('transitionTo');
	});
});

// 型の確かめ(実行時には何もしない。svelte-check と tsc が確かめる)
describe('types read from the table', () => {
	it('narrows the target when the state is known', () => {
		expectTypeOf(light.transition('red', 'next')).toEqualTypeOf<'green'>();
		expectTypeOf(light.next('off', 'power')).toEqualTypeOf<'red' | null>();
		// 状態が和集合なら、そのイベントの行き先の和集合
		expectTypeOf(light.transition(anyLight('red'), 'power')).toEqualTypeOf<'off' | 'red'>();
		expect(light.transition('red', 'next')).toBe('green');
	});

	it('rejects an event the known state does not take', () => {
		// @ts-expect-error off は next を受け付けない
		expect(() => light.transition('off', 'next')).toThrow();
		// @ts-expect-error 表にないイベント
		expect(light.can(anyLight('red'), 'blink')).toBe(false);
	});

	it('narrows the state in the branch where can() is true', () => {
		const state = anyLight('off');
		if (light.can(state, 'next')) {
			expectTypeOf(state).toEqualTypeOf<'red' | 'green' | 'yellow'>();
		} else {
			expectTypeOf(state).toEqualTypeOf<'off'>();
		}
		expect(light.can(state, 'next')).toBe(false);
	});

	it('lists only the events a known state takes', () => {
		expectTypeOf(light.events('off')).toEqualTypeOf<'power'[]>();
		expect(light.events('off')).toEqual(['power']);
	});

	it('types a checked computed target as one of the candidates', () => {
		expectTypeOf(game.transitionTo('playing', 'point', anyGame('interval'))).toEqualTypeOf<
			'playing' | 'interval' | 'finished'
		>();
		expect(game.transitionTo('playing', 'point', anyGame('interval'))).toBe('interval');
	});
});
