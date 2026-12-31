import { page } from 'vitest/browser';
import { createRawSnippet } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import LongPressButton from './LongPressButton.svelte';

const label = createRawSnippet(() => ({ render: () => '<span>+1</span>' }));

function touch(button: Element, type: string, pointerId = 1) {
	button.dispatchEvent(
		new PointerEvent(type, { bubbles: true, cancelable: true, pointerType: 'touch', pointerId })
	);
}

async function setup() {
	const onLongPress = vi.fn();
	const onShortPress = vi.fn();
	const onclick = vi.fn();
	render(LongPressButton, {
		props: { onLongPress, onShortPress, onclick, threshold: 400, type: 'button', children: label }
	});
	const button = page.getByRole('button', { name: '+1' }).element();
	return { button, onLongPress, onShortPress, onclick };
}

describe('LongPressButton.svelte', () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	it('scores once on a long touch, and not again when the finger lifts', async () => {
		const { button, onLongPress, onShortPress } = await setup();
		touch(button, 'pointerdown');
		await vi.advanceTimersByTimeAsync(400);
		touch(button, 'pointerup');
		expect(onLongPress).toHaveBeenCalledTimes(1);
		expect(onShortPress).not.toHaveBeenCalled();
	});

	it('does not score a short touch', async () => {
		const { button, onLongPress, onShortPress } = await setup();
		touch(button, 'pointerdown');
		await vi.advanceTimersByTimeAsync(200);
		touch(button, 'pointerup');
		await vi.advanceTimersByTimeAsync(400);
		expect(onLongPress).not.toHaveBeenCalled();
		expect(onShortPress).toHaveBeenCalledTimes(1);
	});

	it('ignores a second finger while one is pressing (one point, not two)', async () => {
		const { button, onLongPress } = await setup();
		touch(button, 'pointerdown', 1);
		await vi.advanceTimersByTimeAsync(100);
		touch(button, 'pointerdown', 2);
		await vi.advanceTimersByTimeAsync(600);
		expect(onLongPress).toHaveBeenCalledTimes(1);
	});

	it('drops a press when the finger slides off', async () => {
		const { button, onLongPress, onShortPress } = await setup();
		touch(button, 'pointerdown');
		touch(button, 'pointerleave');
		await vi.advanceTimersByTimeAsync(600);
		touch(button, 'pointerup');
		expect(onLongPress).not.toHaveBeenCalled();
		expect(onShortPress).not.toHaveBeenCalled();
	});

	it('ignores the click a browser sends right after a touch, even as a mouse click', async () => {
		const { button, onclick } = await setup();
		touch(button, 'pointerdown');
		touch(button, 'pointerup');
		button.dispatchEvent(
			new PointerEvent('click', { bubbles: true, cancelable: true, pointerType: 'mouse' })
		);
		expect(onclick).not.toHaveBeenCalled();
	});
});
