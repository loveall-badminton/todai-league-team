import { afterEach, describe, expect, it, vi } from 'vitest';
import { flushSync } from 'svelte';
import * as v from 'valibot';
import { PersistedState } from './persistedState.svelte';

const KEY = 'persisted-state-test';
const schema = v.picklist(['a', 'b']);

function fireStorage(key: string, newValue: string | null) {
	window.dispatchEvent(new StorageEvent('storage', { key, newValue, storageArea: localStorage }));
}

describe('PersistedState', () => {
	afterEach(() => localStorage.removeItem(KEY));

	it('starts at the initial value and reads the saved one on load()', () => {
		localStorage.setItem(KEY, JSON.stringify('b'));
		const state = new PersistedState(KEY, schema, 'a');
		expect(state.current).toBe('a');
		state.load();
		expect(state.current).toBe('b');
	});

	it('treats a saved value that does not fit the schema as the initial value', () => {
		localStorage.setItem(KEY, JSON.stringify('z'));
		const state = new PersistedState(KEY, schema, 'a');
		state.load();
		expect(state.current).toBe('a');
	});

	it('saves on write and removes the saved value on reset()', () => {
		const state = new PersistedState(KEY, schema, 'a');
		state.current = 'b';
		expect(localStorage.getItem(KEY)).toBe('"b"');
		state.reset();
		expect(state.current).toBe('a');
		expect(localStorage.getItem(KEY)).toBeNull();
	});

	it('takes the key from a function', () => {
		let id = 'm1';
		const state = new PersistedState(() => `${KEY}-${id}`, schema, 'a');
		state.current = 'b';
		id = 'm2';
		state.load();
		expect(state.current).toBe('a');
		expect(localStorage.getItem(`${KEY}-m1`)).toBe('"b"');
		localStorage.removeItem(`${KEY}-m1`);
	});

	it('follows changes from other tabs while it is read', () => {
		const onExternalChange = vi.fn();
		const state = new PersistedState(KEY, schema, 'a', { onExternalChange });
		const seen: string[] = [];
		const stop = $effect.root(() => {
			$effect(() => {
				seen.push(state.current);
			});
		});
		flushSync();

		fireStorage(KEY, JSON.stringify('b'));
		flushSync();
		fireStorage('other-key', JSON.stringify('a'));
		fireStorage(KEY, null);
		flushSync();

		expect(seen).toEqual(['a', 'b', 'a']);
		expect(onExternalChange.mock.calls).toEqual([['b'], ['a']]);
		stop();
	});
});
