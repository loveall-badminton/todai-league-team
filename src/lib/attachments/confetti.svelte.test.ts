import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const fire = vi.fn();
const create = vi.fn(() => fire);
vi.mock('canvas-confetti', () => ({ default: { create } }));

const { confettiOnWin, sideColors, sideOrigin } = await import('./confetti');

function row(): HTMLElement {
	const node = document.createElement('div');
	node.style.cssText = 'position:fixed;left:0;top:0;width:400px;height:40px';
	// テストのページにはテーマの CSS がないので、コートの色をここで決める
	node.style.setProperty('--color-court-a-solid', 'oklch(59% 0.22 0)');
	node.style.setProperty('--color-court-a', 'rgb(190, 24, 93)');
	node.style.setProperty('--color-court-a-border', 'color-mix(in oklch, red 40%, white)');
	document.body.appendChild(node);
	return node;
}

describe('confettiOnWin', () => {
	beforeEach(() => fire.mockClear());
	afterEach(() => vi.restoreAllMocks());

	it('stays still on first show, and fires once when a side newly wins', async () => {
		const node = row();
		confettiOnWin('A', 'rubber')(node);
		confettiOnWin('A', 'rubber')(node);
		await Promise.resolve();
		expect(fire).not.toHaveBeenCalled();

		const other = row();
		confettiOnWin(null, 'rubber')(other);
		confettiOnWin('B', 'rubber')(other);
		await vi.waitFor(() => expect(fire).toHaveBeenCalledTimes(1));
		expect(create).toHaveBeenCalledWith(undefined, expect.objectContaining({ useWorker: false }));
		expect(fire.mock.calls[0][0]).toMatchObject({ angle: 110 });
		// 同じ値で付け直されても、もう出さない
		confettiOnWin('B', 'rubber')(other);
		await Promise.resolve();
		expect(fire).toHaveBeenCalledTimes(1);
		node.remove();
		other.remove();
	});

	it('does not fire when a win is undone', async () => {
		const node = row();
		confettiOnWin('A', 'rubber')(node);
		confettiOnWin(null, 'rubber')(node);
		await Promise.resolve();
		expect(fire).not.toHaveBeenCalled();
		node.remove();
	});

	it('does not fire when the phone asks for reduced motion', async () => {
		vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList);
		const node = row();
		confettiOnWin(null, 'tie')(node);
		confettiOnWin('A', 'tie')(node);
		await Promise.resolve();
		expect(fire).not.toHaveBeenCalled();
		node.remove();
	});

	it('fires three times for a tie', async () => {
		const node = row();
		confettiOnWin(null, 'tie')(node);
		confettiOnWin('A', 'tie')(node);
		await vi.waitFor(() => expect(fire).toHaveBeenCalledTimes(3));
		node.remove();
	});
});

describe('sideColors and sideOrigin', () => {
	it('turns theme colours into hex for the library', () => {
		const node = row();
		const colors = sideColors(node, 'A');
		expect(colors).toHaveLength(3);
		expect(colors?.[1]).toBe('#be185d');
		for (const c of colors ?? []) expect(c).toMatch(/^#[0-9a-f]{6}$/);
		node.remove();
	});

	it('starts from the winning side of the element', () => {
		const node = row();
		const a = sideOrigin(node, 'A');
		const b = sideOrigin(node, 'B');
		expect(a.x).toBeLessThan(b.x);
		expect(a.y).toBe(b.y);
		node.remove();
	});
});
