// DOM が要るので client(ブラウザ)プロジェクトで動かす(*.svelte.test.ts)
import { afterEach, describe, expect, test, vi } from 'vitest';
import { restorePreHydrationInput, type PreHydrationInput } from './preHydrationInput';

function record(entries: [Node, { value: string } | { checked: boolean }][]) {
	const stop = vi.fn();
	const recorded: PreHydrationInput = { typed: new Map(entries), stop };
	window.__preHydrationInput = recorded;
	return stop;
}

// プロジェクトの型には Workers の型(HTMLRewriter の Element など)が入っていて DOM の Element とぶつかるので、
// HTML を文字列で入れて取り出し、型は Node で扱う
function mount<T extends Node>(html: string, selector: string): T {
	document.body.insertAdjacentHTML('beforeend', html);
	const element = document.body.querySelector(selector);
	if (!element) throw new Error(`${selector} was not mounted`);
	return element as unknown as T;
}

function detached(html: string): HTMLInputElement {
	const template = document.createElement('template');
	template.innerHTML = html;
	return template.content.firstElementChild as HTMLInputElement;
}

function inputEvents(element: EventTarget) {
	const events: string[] = [];
	element.addEventListener('input', () => events.push('input'));
	element.addEventListener('change', () => events.push('change'));
	return events;
}

afterEach(() => {
	document.body.replaceChildren();
	delete window.__preHydrationInput;
});

describe('restorePreHydrationInput', () => {
	test('puts back a value that hydration reset and notifies listeners', () => {
		const input = mount<HTMLInputElement>('<input value="initial">', 'input');
		const events = inputEvents(input);
		const stop = record([[input, { value: 'typed' }]]);

		restorePreHydrationInput();

		expect(input.value).toBe('typed');
		expect(events).toEqual(['input', 'change']);
		expect(stop).toHaveBeenCalledOnce();
		expect(window.__preHydrationInput).toBeUndefined();
	});

	test('restores textarea and select values', () => {
		const textarea = mount<HTMLTextAreaElement>('<textarea></textarea>', 'textarea');
		const select = mount<HTMLSelectElement>(
			'<select><option value="1">one</option><option value="2">two</option></select>',
			'select'
		);
		record([
			[textarea, { value: 'memo' }],
			[select, { value: '2' }]
		]);

		restorePreHydrationInput();

		expect(textarea.value).toBe('memo');
		expect(select.value).toBe('2');
	});

	test('restores a checkbox state', () => {
		const checkbox = mount<HTMLInputElement>('<input type="checkbox">', 'input');
		record([[checkbox, { checked: true }]]);

		restorePreHydrationInput();

		expect(checkbox.checked).toBe(true);
	});

	test('leaves fields that already hold the typed value alone', () => {
		const input = mount<HTMLInputElement>('<input value="typed">', 'input');
		const events = inputEvents(input);
		record([[input, { value: 'typed' }]]);

		restorePreHydrationInput();

		expect(events).toEqual([]);
	});

	test('skips fields that hydration replaced', () => {
		const input = detached('<input value="initial">');
		record([[input, { value: 'typed' }]]);

		restorePreHydrationInput();

		expect(input.value).toBe('initial');
	});

	test('does nothing without a record', () => {
		expect(() => restorePreHydrationInput()).not.toThrow();
	});
});
