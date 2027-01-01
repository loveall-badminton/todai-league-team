import type { Attachment } from 'svelte/attachments';
import {
	isDocumentVisible,
	onDocumentVisibilityChange
} from '#lib/utils/documentVisibility.svelte.ts';
import { defineMachine, type Transitions } from '#lib/stateMachine/machine.ts';

/**
 * released: 持っていない / requesting: 頼んで返事を待っている / held: 持っている /
 * stopped: 元に戻した(あとから返事が来たら、すぐ手放す)
 */
type WakeLockState = 'released' | 'requesting' | 'held' | 'stopped';
/** lost: ページが隠れるなどして、ブラウザが手放した */
type WakeLockEvent = 'request' | 'granted' | 'refused' | 'lost' | 'stop';

export const wakeLockMachine = defineMachine('wakeLock', {
	released: { request: 'requesting', stop: 'stopped' },
	requesting: { granted: 'held', refused: 'released', stop: 'stopped' },
	held: { lost: 'released', stop: 'stopped' },
	stopped: {}
} satisfies Transitions<WakeLockState, WakeLockEvent>);

/**
 * 画面が消えないようにする(Screen Wake Lock)。返す関数で元に戻す。
 *
 * ページが隠れるとブラウザが自動で手放すので、ページがまた見えたときに取り直す。
 * 対応していないブラウザや、省電力モードで断られたときは何もしない(画面はふだんどおり消える)。
 */
export function holdScreenWakeLock(): () => void {
	if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) return () => {};

	let state: WakeLockState = 'released';
	let sentinel: WakeLockSentinel | null = null;

	/** 今の状態で受け付けるイベントだけ進める。受け付けなければ false */
	function send(event: WakeLockEvent) {
		const next = wakeLockMachine.next(state, event);
		if (next === null) return false;
		state = next;
		return true;
	}

	async function acquire() {
		// 持っている・頼んでいる・止めたあとは、表が request を受け付けない
		if (!isDocumentVisible() || !send('request')) return;
		try {
			const lock = await navigator.wakeLock.request('screen');
			if (!send('granted')) {
				await lock.release();
				return;
			}
			sentinel = lock;
			lock.addEventListener('release', () => {
				if (sentinel !== lock) return;
				sentinel = null;
				send('lost');
			});
		} catch {
			// 断られたら諦める(電池残量が少ないときなど)。次にページが見えたときに頼み直す
			send('refused');
		}
	}

	const stopWatchingVisibility = onDocumentVisibilityChange(() => void acquire());
	void acquire();

	return () => {
		send('stop');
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
