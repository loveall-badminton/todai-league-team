import type { Attachment } from 'svelte/attachments';
import type confettiModule from 'canvas-confetti';

// 勝ちが決まった瞬間に、勝った側のコートの色の紙吹雪を、その側から吹き上げる。
// `{@attach confettiOnWin(rubber.winnerSide, 'rubber')}` のように勝った側を渡す。
// 値が変わるたびに Svelte が付け直すので、要素ごとに前の値を覚えておき、
// 勝った側が新しく決まったときだけ出す。最初に表示したとき(もう終わっている試合)と、
// 取り消しで勝ちが消えたときは出さない。視差効果を減らす設定でも出さない。

type Side = 'A' | 'B';
type Confetti = ReturnType<typeof confettiModule.create>;

/** rubber は種目が終わったとき(小さく1回)、tie は対抗戦の勝敗が決まったとき(大きく3回) */
export type ConfettiSize = 'rubber' | 'tie';

const lastWinners = new WeakMap<Element, Side | null>();

function newlyWon(node: Element, winner: Side | null): boolean {
	const had = lastWinners.has(node);
	const previous = lastWinners.get(node);
	lastWinners.set(node, winner);
	return had && winner !== null && previous !== winner;
}

function prefersReducedMotion(): boolean {
	return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

// 紙吹雪のライブラリは、初めて出すときに読み込む。ページを開くときには読み込まない
let instance: Promise<Confetti> | null = null;
function getConfetti(): Promise<Confetti> {
	// CSP が blob: の Worker を許さないので、Worker を使わずに描く
	instance ??= import('canvas-confetti').then((m) =>
		m.default.create(undefined, { resize: true, useWorker: false, disableForReducedMotion: true })
	);
	return instance;
}

/**
 * テーマの色(oklch や color-mix)を、ライブラリが読める #rrggbb にする。
 * 一度 color に入れて計算させてから、1 画素だけ描いて読み取る
 */
function toHex(node: Element, cssColor: string, ctx: CanvasRenderingContext2D): string | null {
	const probe = document.createElement('span');
	probe.style.color = cssColor;
	node.appendChild(probe);
	const computed = getComputedStyle(probe).color;
	probe.remove();
	if (!computed) return null;
	ctx.clearRect(0, 0, 1, 1);
	ctx.fillStyle = computed;
	ctx.fillRect(0, 0, 1, 1);
	const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
	if (a === 0) return null;
	return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

/** 勝った側のコートの色を3段階(濃い・文字・枠線)。読めなければライブラリの既定の色にする */
export function sideColors(node: Element, side: Side): string[] | undefined {
	const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
	if (!ctx) return undefined;
	const key = side === 'A' ? 'court-a' : 'court-b';
	const colors = [`${key}-solid`, key, `${key}-border`]
		.map((name) => toHex(node, `var(--color-${name})`, ctx))
		.filter((c): c is string => c !== null);
	return colors.length > 0 ? colors : undefined;
}

/** 勝った側(A は左、B は右)の位置。画面の外にあっても、画面の端から出す */
export function sideOrigin(node: Element, side: Side): { x: number; y: number } {
	const rect = node.getBoundingClientRect();
	const x = rect.left + rect.width * (side === 'A' ? 0.25 : 0.75);
	const y = rect.top + rect.height / 2;
	const clamp = (v: number) => Math.min(0.9, Math.max(0.1, v));
	return { x: clamp(x / window.innerWidth), y: clamp(y / window.innerHeight) };
}

async function burst(node: HTMLElement, side: Side, size: ConfettiSize): Promise<void> {
	const fire = await getConfetti();
	const colors = sideColors(node, side);
	const origin = sideOrigin(node, side);
	// 勝った側から、画面の内側へ向けて少し斜めに吹き上げる
	const angle = side === 'A' ? 70 : 110;
	if (size === 'rubber') {
		void fire({
			particleCount: 40,
			spread: 55,
			startVelocity: 30,
			scalar: 0.8,
			angle,
			origin,
			colors
		});
		return;
	}
	for (const [i, delay] of [0, 250, 500].entries()) {
		setTimeout(() => {
			void fire({
				particleCount: i === 0 ? 120 : 60,
				spread: 80,
				startVelocity: 45,
				angle,
				origin,
				colors
			});
		}, delay);
	}
}

/** 勝った側が新しく決まったら、紙吹雪を出す */
export function confettiOnWin(
	winner: Side | null | undefined,
	size: ConfettiSize
): Attachment<HTMLElement> {
	return (node) => {
		const side = winner ?? null;
		if (!newlyWon(node, side) || side === null || prefersReducedMotion()) return;
		// 読み込めなかったら出さないだけ。観戦の邪魔はしない
		burst(node, side, size).catch(() => {});
	};
}
