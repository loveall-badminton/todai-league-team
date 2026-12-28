import type { Attachment } from 'svelte/attachments';
import {
	isDocumentVisible,
	onDocumentVisibilityChange
} from '#lib/utils/documentVisibility.svelte.ts';

/**
 * 画面が消えないようにする(Screen Wake Lock)。返す関数で元に戻す。
 *
 * ページが隠れるとブラウザが自動で手放すので、ページがまた見えたときに取り直す。
 * 対応していないブラウザや、省電力モードで断られたときは何もしない(画面はふだんどおり消える)。
 */
export function holdScreenWakeLock(): () => void {
	if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) return () => {};

	let sentinel: WakeLockSentinel | null = null;
	let requesting = false;
	let stopped = false;

	async function acquire() {
		if (stopped || requesting || sentinel || !isDocumentVisible()) return;
		requesting = true;
		try {
			const lock = await navigator.wakeLock.request('screen');
			if (stopped) {
				await lock.release();
				return;
			}
			sentinel = lock;
			lock.addEventListener('release', () => {
				if (sentinel === lock) sentinel = null;
			});
		} catch {
			// 断られたら諦める(電池残量が少ないときなど)
		} finally {
			requesting = false;
		}
	}

	const stopWatchingVisibility = onDocumentVisibilityChange(() => void acquire());
	void acquire();

	return () => {
		stopped = true;
		stopWatchingVisibility();
		void sentinel?.release();
		sentinel = null;
	};
}

/**
 * 付けた要素が画面にある間、画面を消さない。`{@attach keepScreenOn}`。
 * 条件つきなら `{@attach active && keepScreenOn}`
 */
export const keepScreenOn: Attachment = () => holdScreenWakeLock();
