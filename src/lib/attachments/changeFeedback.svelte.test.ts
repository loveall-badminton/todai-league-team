import { describe, expect, it, vi } from 'vitest';
import { flashOnChange, popOnChange } from './changeFeedback';

describe('change feedback', () => {
	it('does not animate on first show, then animates when the value changes', () => {
		const node = document.createElement('span');
		// テストのページにはテーマの CSS がないので、光らせる色をここで決める
		node.style.setProperty('--color-success-soft', 'rgb(209, 250, 229)');
		document.body.appendChild(node);
		const animate = vi.spyOn(node, 'animate');

		flashOnChange('1-0')(node);
		expect(animate).not.toHaveBeenCalled();

		flashOnChange('1-0')(node);
		expect(animate).not.toHaveBeenCalled();

		flashOnChange('2-0')(node);
		expect(animate).toHaveBeenCalledTimes(1);
		node.remove();
	});

	it('pops the referee score when it changes', () => {
		const node = document.createElement('span');
		document.body.appendChild(node);
		const animate = vi.spyOn(node, 'animate');
		popOnChange(3)(node);
		popOnChange(4)(node);
		expect(animate).toHaveBeenCalledTimes(1);
		node.remove();
	});

	it('does not pop when the phone asks for reduced motion', () => {
		const node = document.createElement('span');
		const animate = vi.spyOn(node, 'animate');
		const matchMedia = vi
			.spyOn(window, 'matchMedia')
			.mockReturnValue({ matches: true } as MediaQueryList);
		popOnChange(3)(node);
		popOnChange(4)(node);
		expect(animate).not.toHaveBeenCalled();
		matchMedia.mockRestore();
	});
});
