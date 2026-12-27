import type { Attachment } from 'svelte/attachments';

/**
 * 横にスクロールする領域を右端まで送る。`{@attach scrollToEnd(columns.length)}` のように、
 * 中身が増えたことのわかる値を渡すと、値が変わるたびに右端へ送り直す(いちばん新しいものが右にあるとき)
 */
export function scrollToEnd(key: unknown): Attachment<HTMLElement> {
	return (node) => {
		// key は読むだけで使わない(値が変わったことで Svelte がこの関数を呼び直す)
		void key;
		node.scrollLeft = node.scrollWidth;
	};
}
