import { afterEach, describe, expect, it, vi } from 'vitest';
import { holdScreenWakeLock } from './wakeLock';

class FakeSentinel extends EventTarget {
	released = false;
	async release() {
		this.released = true;
		this.dispatchEvent(new Event('release'));
	}
}

function setUp({ supported = true, visible = true, reject = false } = {}) {
	const sentinels: FakeSentinel[] = [];
	const doc = Object.assign(new EventTarget(), {
		visibilityState: visible ? 'visible' : 'hidden'
	});
	const request = vi.fn(async () => {
		if (reject) throw new DOMException('denied', 'NotAllowedError');
		const sentinel = new FakeSentinel();
		sentinels.push(sentinel);
		return sentinel;
	});
	vi.stubGlobal('document', doc);
	vi.stubGlobal('navigator', supported ? { wakeLock: { request } } : {});
	return { doc, request, sentinels };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

afterEach(() => vi.unstubAllGlobals());

describe('holdScreenWakeLock', () => {
	it('keeps the screen on and lets it go when stopped', async () => {
		const { request, sentinels } = setUp();
		const stop = holdScreenWakeLock();
		await flush();
		expect(request).toHaveBeenCalledWith('screen');
		stop();
		expect(sentinels[0].released).toBe(true);
	});

	it('asks again when the page becomes visible after the browser let it go', async () => {
		const { doc, request, sentinels } = setUp();
		const stop = holdScreenWakeLock();
		await flush();
		// ページが隠れると、ブラウザが手放す
		await sentinels[0].release();
		doc.visibilityState = 'visible';
		doc.dispatchEvent(new Event('visibilitychange'));
		await flush();
		expect(request).toHaveBeenCalledTimes(2);
		stop();
		expect(sentinels[1].released).toBe(true);
	});

	it('waits until the page is visible', async () => {
		const { doc, request } = setUp({ visible: false });
		const stop = holdScreenWakeLock();
		await flush();
		expect(request).not.toHaveBeenCalled();
		doc.visibilityState = 'visible';
		doc.dispatchEvent(new Event('visibilitychange'));
		await flush();
		expect(request).toHaveBeenCalledTimes(1);
		stop();
	});

	it('releases a lock that arrives after it was stopped', async () => {
		const { sentinels } = setUp();
		const stop = holdScreenWakeLock();
		stop();
		await flush();
		expect(sentinels[0].released).toBe(true);
	});

	it('does nothing where the browser has no wake lock or refuses it', async () => {
		setUp({ supported: false });
		expect(() => holdScreenWakeLock()()).not.toThrow();
		const { request } = setUp({ reject: true });
		const stop = holdScreenWakeLock();
		await flush();
		expect(request).toHaveBeenCalledTimes(1);
		expect(() => stop()).not.toThrow();
	});
});
