import { afterEach, describe, expect, it, vi } from 'vitest';
import { flushSync } from 'svelte';
import {
	documentVisibility,
	isDocumentVisible,
	onDocumentVisibilityChange
} from './documentVisibility.svelte';

let visibility: DocumentVisibilityState = 'visible';

function setVisibility(next: DocumentVisibilityState) {
	visibility = next;
	document.dispatchEvent(new Event('visibilitychange'));
}

describe('documentVisibility', () => {
	vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
	afterEach(() => {
		visibility = 'visible';
	});

	it('calls back with whether the page is visible, until stopped', () => {
		const callback = vi.fn();
		const stop = onDocumentVisibilityChange(callback);
		setVisibility('hidden');
		setVisibility('visible');
		stop();
		setVisibility('hidden');

		expect(callback.mock.calls).toEqual([[false], [true]]);
		expect(isDocumentVisible()).toBe(false);
	});

	it('can be read reactively', () => {
		const seen: boolean[] = [];
		const stop = $effect.root(() => {
			$effect(() => {
				seen.push(documentVisibility.current);
			});
		});
		flushSync();
		setVisibility('hidden');
		flushSync();
		setVisibility('visible');
		flushSync();
		stop();

		expect(seen).toEqual([true, false, true]);
	});
});
