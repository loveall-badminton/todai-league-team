import type { Attachment } from 'svelte/attachments';

// 値が変わったことを、一瞬の動きで伝える。最初に表示したときは動かさない。
// `{@attach popOnChange(score)}` のように値を渡すと、値が変わるたびに Svelte が付け直すので、
// 要素ごとに前の値を覚えておき、違っていたときだけ動かす。

const lastValues = new WeakMap<Element, unknown>();

function changed(node: Element, value: unknown): boolean {
	const had = lastValues.has(node);
	const previous = lastValues.get(node);
	lastValues.set(node, value);
	return had && !Object.is(previous, value);
}

function prefersReducedMotion(): boolean {
	return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** 値が変わったら、少し大きくしてから戻す(審判の得点など)。視差効果を減らす設定では動かさない */
export function popOnChange(value: unknown): Attachment<HTMLElement> {
	return (node) => {
		if (!changed(node, value) || prefersReducedMotion()) return;
		node.animate([{ transform: 'scale(1.18)' }, { transform: 'scale(1)' }], {
			duration: 220,
			easing: 'cubic-bezier(0.33, 1, 0.68, 1)'
		});
	};
}

/** 値が変わったら、背景を一瞬だけ緑に光らせて消す(ライブの得点など)。色が変わるだけなので、どの設定でも出す */
export function flashOnChange(value: unknown): Attachment<HTMLElement> {
	return (node) => {
		if (!changed(node, value)) return;
		const color = getComputedStyle(node).getPropertyValue('--color-success-soft').trim();
		if (!color) return;
		node.animate([{ backgroundColor: color }, { backgroundColor: 'transparent' }], {
			duration: 1500,
			easing: 'ease-out'
		});
	};
}
