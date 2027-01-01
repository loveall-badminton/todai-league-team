import { describe, expect, it } from 'vitest';
import { readLimitedBody } from './readLimitedBody';

function streamOf(...parts: string[]) {
	const encoder = new TextEncoder();
	return new ReadableStream<Uint8Array>({
		start(controller) {
			for (const part of parts) controller.enqueue(encoder.encode(part));
			controller.close();
		}
	});
}

const post = (body: BodyInit | null, headers: Record<string, string> = {}) =>
	new Request('http://localhost/', {
		method: 'POST',
		body,
		headers,
		duplex: 'half'
	} as RequestInit);

describe('readLimitedBody', () => {
	it('reads a body within the limit, multibyte characters included', async () => {
		expect(await readLimitedBody(post('こんにちは'), 15)).toBe('こんにちは');
		expect(await readLimitedBody(post(streamOf('ab', 'cd')), 4)).toBe('abcd');
		expect(await readLimitedBody(post(null), 4)).toBe('');
	});

	it('refuses by Content-Length before reading anything', async () => {
		const request = post('abc', { 'content-length': '9000' });
		expect(await readLimitedBody(request, 8000)).toBeNull();
		expect(request.bodyUsed).toBe(false);
	});

	// Content-Length のない(chunked の)本文も、上限を超えたところで止める
	it('stops a streamed body once it passes the limit', async () => {
		expect(await readLimitedBody(post(streamOf('abc', 'def')), 4)).toBeNull();
	});
});
