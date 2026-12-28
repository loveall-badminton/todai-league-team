import { createSubscriber } from 'svelte/reactivity';

/** ページが見えているか。サーバーでは true */
export function isDocumentVisible(): boolean {
	return typeof document === 'undefined' || document.visibilityState === 'visible';
}

/**
 * ページが見えたり隠れたりするたびに callback を呼ぶ。返す関数で止める。
 * サーバーでは何もしない。
 */
export function onDocumentVisibilityChange(callback: (visible: boolean) => void): () => void {
	if (typeof document === 'undefined') return () => {};
	const listener = () => callback(isDocumentVisible());
	document.addEventListener('visibilitychange', listener);
	return () => document.removeEventListener('visibilitychange', listener);
}

/**
 * ページが見えているかを、リアクティブに読む(`documentVisibility.current`)。
 * 読んでいる $derived やテンプレートがある間だけ visibilitychange を聞く。
 */
class DocumentVisibility {
	#subscribe = createSubscriber((update) => onDocumentVisibilityChange(update));

	get current(): boolean {
		this.#subscribe();
		return isDocumentVisible();
	}
}

export const documentVisibility = new DocumentVisibility();
