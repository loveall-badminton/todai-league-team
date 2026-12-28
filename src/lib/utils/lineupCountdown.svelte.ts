import { createSubscriber } from 'svelte/reactivity';
import { documentVisibility } from './documentVisibility.svelte';
import { toTimestamp, tournamentDateBaseMs } from './timeOfDay';

const TICK_MS = 10_000;

/**
 * @param getTournamentDate 大会実施日 (YYYY-MM-DD) を返すgetter。未設定なら当日として扱う(従来の挙動)。
 *   $props() の値をリアクティブに読むため、値ではなくgetterで受け取る。
 */
export function useLineupClock(getTournamentDate?: () => string | null | undefined) {
	// 現在時刻は Svelte の外にある値なので、$effect + $state ではなく createSubscriber で扱う。
	// remainingMin を読んでいる $derived / テンプレートがある間だけタイマーが動き、
	// TICK_MS ごとに再計算される。
	const subscribe = createSubscriber((update) => {
		const timer = setInterval(update, TICK_MS);
		return () => clearInterval(timer);
	});

	// "08:30" のような HH:mm(大会実施日の時刻)と ISO 文字列の両方を受け付ける。
	// 解釈できない値は null(表示しない)。
	function remainingMin(target: string | null | undefined): number | null {
		subscribe();
		// 隠れている間はタイマーが間引かれる。戻った瞬間に計算し直す
		void documentVisibility.current;
		if (!target) return null;
		const timestamp = toTimestamp(target, tournamentDateBaseMs(getTournamentDate?.()));
		if (timestamp === null) return null;
		return Math.ceil((timestamp - Date.now()) / 60_000);
	}

	return { remainingMin };
}
