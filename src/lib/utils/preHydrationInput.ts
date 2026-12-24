/** hydration 前の入力。src/app.html のインラインスクリプトが記録する */
export type PreHydrationInput = {
	typed: Map<Node, { value: string } | { checked: boolean }>;
	/** 記録をやめる */
	stop: () => void;
};

/**
 * hydration の前に入力された値を、hydration 後の入力欄に戻す。
 * hydration は入力欄を初期値に戻すので、画面が出てすぐに入力すると文字が消えてしまう。
 * 戻した欄には input / change イベントを出し、フォームや bind:value の状態にも反映させる。
 * ルートのレイアウトの onMount(ページの部品が hydrate された後)で 1 回だけ呼ぶ。
 */
export function restorePreHydrationInput(target: Window = window) {
	const recorded = target.__preHydrationInput;
	if (!recorded) return;
	recorded.stop();
	delete target.__preHydrationInput;

	for (const [element, saved] of recorded.typed) {
		if (!element.isConnected) continue;
		if (
			!(element instanceof HTMLInputElement) &&
			!(element instanceof HTMLTextAreaElement) &&
			!(element instanceof HTMLSelectElement)
		) {
			continue;
		}
		if ('checked' in saved) {
			if (!(element instanceof HTMLInputElement) || element.checked === saved.checked) continue;
			element.checked = saved.checked;
		} else {
			if (element.value === saved.value) continue;
			element.value = saved.value;
		}
		element.dispatchEvent(new Event('input', { bubbles: true }));
		element.dispatchEvent(new Event('change', { bubbles: true }));
	}
}
