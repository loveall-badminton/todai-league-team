<!--
@component
審判の得点ボタン。指やペンが画面にかすっただけで点が入らないよう、タッチは長押しで、マウスとキーボードは押してすぐ確定する。
-->
<script lang="ts">
	import { cn } from '#lib/utils/cn.ts';

	let {
		class: className = '',
		disabled = false,
		threshold = 450,
		onShortPress,
		onLongPress,
		onclick,
		children,
		type = 'submit'
	}: {
		class?: string;
		disabled?: boolean;
		/** タッチで確定するまでの長押し時間(ミリ秒) */
		threshold?: number;
		/** タッチが threshold より短かったとき(点は入らない) */
		onShortPress?: () => void;
		/** タッチの長押しで確定したとき。無ければ外側のフォームを送る */
		onLongPress?: () => void;
		/** マウスとキーボードの操作。すぐ呼ばれる */
		onclick?: (event: MouseEvent) => void;
		children: import('svelte').Snippet;
		type?: 'submit' | 'button';
	} = $props();

	let pressing = $state(false);
	let progress = $state(0);
	let timerId: ReturnType<typeof setTimeout> | null = null;
	let rafId: number | null = null;
	let startTime = 0;
	// タッチやペンで最後に指を離した時刻。そのあとにブラウザが送る click を点にしない
	let lastTouchEndAt = -Infinity;
	const TOUCH_CLICK_WINDOW_MS = 1000;

	function cancelPress() {
		if (timerId != null) {
			clearTimeout(timerId);
			timerId = null;
		}
		if (rafId != null) {
			cancelAnimationFrame(rafId);
			rafId = null;
		}
		pressing = false;
		progress = 0;
	}

	function tickProgress() {
		if (!pressing) return;
		progress = Math.min(1, (Date.now() - startTime) / threshold);
		rafId = requestAnimationFrame(tickProgress);
	}

	// The long-press guard exists to stop accidental screen contact (a brushed
	// finger/pencil) from scoring — that risk is specific to touch/pen. A mouse
	// click (real pointer or trackpad) and keyboard activation are deliberate
	// single actions, so they go through `onclick` immediately, same as any
	// other button.
	function onPointerDown(e: PointerEvent) {
		if (e.pointerType === 'mouse') {
			// マウスでボタンを押した: このあとの click はマウスのもの
			lastTouchEndAt = -Infinity;
			return;
		}
		if (disabled) return;
		e.preventDefault();
		const form = (e.currentTarget as HTMLButtonElement).closest('form');
		pressing = true;
		startTime = Date.now();
		progress = 0;
		rafId = requestAnimationFrame(tickProgress);
		timerId = setTimeout(() => {
			cancelPress();
			// 長押しが決まったことを指に伝える(振動できる端末だけ。iPhone の Safari は振動しない)
			navigator.vibrate?.(15);
			if (onLongPress) onLongPress();
			else form?.requestSubmit();
		}, threshold);
	}

	function onPointerUp(e: PointerEvent) {
		if (e.pointerType === 'mouse') return;
		e.preventDefault();
		lastTouchEndAt = performance.now();
		const wasPressing = pressing;
		cancelPress();
		if (wasPressing) onShortPress?.();
	}

	function onPointerCancel(e: PointerEvent) {
		if (e.pointerType === 'mouse') return;
		lastTouchEndAt = performance.now();
		cancelPress();
	}

	// タッチのあとには、ブラウザが click も送ってくる(pointerdown / pointerup の preventDefault では止まらない)。
	// それを通すと、短いタッチでも点が入り、長押しのあとは 2 点入る。タッチの点は長押しの onLongPress だけで入れ、
	// click はマウスとキーボードのときだけ onclick に渡す
	function onClick(e: MouseEvent) {
		// タッチを離した直後の click は、ブラウザが何と言ってもタッチのものとみなす。
		// iPhone の Safari などは、タップのあとの click を pointerType が 'mouse' や空で送ってくることがある。
		// マウスで押したときは、直前に pointerType が 'mouse' の pointerdown が来るので区別できる
		const pointerType = (e as PointerEvent).pointerType;
		const fromTouch =
			pointerType === 'touch' ||
			pointerType === 'pen' ||
			performance.now() - lastTouchEndAt < TOUCH_CLICK_WINDOW_MS;
		if (fromTouch) {
			e.preventDefault();
			return;
		}
		onclick?.(e);
	}

	const r = 18;
	const circ = 2 * Math.PI * r;
</script>

<button
	class={cn('relative touch-none select-none', className)}
	{disabled}
	{type}
	onclick={onClick}
	onpointerdown={onPointerDown}
	onpointerup={onPointerUp}
	onpointercancel={onPointerCancel}
	onpointerleave={onPointerCancel}
>
	{@render children()}

	{#if pressing}
		<span class="pointer-events-none absolute inset-0 flex items-center justify-center">
			<svg class="absolute inset-0 h-full w-full -rotate-90" viewBox="0 0 40 40">
				<circle
					cx="20"
					cy="20"
					{r}
					fill="none"
					stroke="rgba(255,255,255,0.5)"
					stroke-width="3"
					stroke-dasharray={circ}
					stroke-dashoffset={circ * (1 - progress)}
					stroke-linecap="round"
				/>
			</svg>
		</span>
	{/if}
</button>
