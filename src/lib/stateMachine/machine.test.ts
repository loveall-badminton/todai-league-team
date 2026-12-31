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

describe('events whose target is computed', () => {
	type Game = 'playing' | 'interval' | 'finished';
	const game = defineMachine<Game, 'point' | 'resume'>('game', {
		playing: { point: ['playing', 'interval', 'finished'] },
		interval: { resume: 'playing' },
		finished: {}
	});

	it('lists the candidates and accepts a computed target among them', () => {
		expect(game.targets('playing', 'point')).toEqual(['playing', 'interval', 'finished']);
		expect(game.transitionTo('playing', 'point', 'interval')).toBe('interval');
		expect(game.transitionTo('interval', 'resume', 'playing')).toBe('playing');
	});

	it('refuses a computed target outside the table', () => {
		expect(() => game.transitionTo('interval', 'resume', 'finished')).toThrow(
			'game: interval から resume で finished には移れません'
		);
		expect(() => game.transitionTo('finished', 'point', 'playing')).toThrow(
			'game: finished では point を受け付けません'
		);
	});

	it('asks for transitionTo when there is more than one target', () => {
		expect(() => game.next('playing', 'point')).toThrow('transitionTo');
	});
});
