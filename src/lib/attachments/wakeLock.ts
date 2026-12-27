import type { Attachment } from 'svelte/attachments';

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
		if (stopped || requesting || sentinel || document.visibilityState !== 'visible') return;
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

	const onVisibilityChange = () => void acquire();
	document.addEventListener('visibilitychange', onVisibilityChange);
	void acquire();

	return () => {
		stopped = true;
		document.removeEventListener('visibilitychange', onVisibilityChange);
		void sentinel?.release();
		sentinel = null;
	};
}

/**
 * 付けた要素が画面にある間、画面を消さない。`{@attach keepScreenOn}`。
 * 条件つきなら `{@attach active && keepScreenOn}`
 */
export const keepScreenOn: Attachment = () => holdScreenWakeLock();
