import { describe, expect, it, vi } from 'vitest';
import * as v from 'valibot';
import {
	MAX_REPORTS_PER_PAGE,
	clientErrorReportSchema,
	createClientErrorReporter,
	describeError
} from './clientErrors';

const base = { kind: 'error', path: '/referee/m1', version: '1' } as const;

describe('describeError', () => {
	it('keeps the name, message and stack of an Error', () => {
		const error = new TypeError('x is undefined');
		expect(describeError(error)).toEqual({
			message: 'TypeError: x is undefined',
			stack: error.stack
		});
	});

	it('turns anything else into a string and cuts long messages', () => {
		expect(describeError('boom')).toEqual({ message: 'boom' });
		expect(describeError('a'.repeat(600)).message).toHaveLength(500);
	});
});

describe('createClientErrorReporter', () => {
	it('sends a report that the server schema accepts', () => {
		const send = vi.fn();
		createClientErrorReporter(send)({ ...base, error: new Error('boom') });

		expect(send).toHaveBeenCalledOnce();
		expect(v.safeParse(clientErrorReportSchema, send.mock.calls[0][0]).success).toBe(true);
	});

	it('sends the same error only once', () => {
		const send = vi.fn();
		const report = createClientErrorReporter(send);
		report({ ...base, error: new Error('boom') });
		report({ ...base, error: new Error('boom') });

		expect(send).toHaveBeenCalledOnce();
	});

	it(`stops after ${MAX_REPORTS_PER_PAGE} different errors`, () => {
		const send = vi.fn();
		const report = createClientErrorReporter(send);
		for (let i = 0; i < MAX_REPORTS_PER_PAGE + 3; i++)
			report({ ...base, error: new Error(`e${i}`) });

		expect(send).toHaveBeenCalledTimes(MAX_REPORTS_PER_PAGE);
	});

	it('skips errors that do not come from the app', () => {
		const send = vi.fn();
		const report = createClientErrorReporter(send);
		report({
			...base,
			error: new Error('ResizeObserver loop completed with undelivered notifications.')
		});
		const fromExtension = new Error('boom');
		fromExtension.stack = 'Error: boom\n    at chrome-extension://abc/content.js:1:1';
		report({ ...base, error: fromExtension });

		expect(send).not.toHaveBeenCalled();
	});
});
