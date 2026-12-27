/**
 * デザインの決まり(src/routes/layout.css の @theme)を守っているかを調べる。
 * 色は役割のトークン(success / warning / danger / info / court-a / court-b)、
 * 文字は text-2xs 以上の段、太さは font-normal と font-bold、角の丸みは container / element / control / full だけを使う。
 * 動き続けるアニメーションには motion-safe: を付け、transition-all は使わない。
 * 白や黒の面はダークモードで反転しないので、面には bg-surface か zinc の段を使う。
 * 部品と見本は Storybook(pnpm storybook)で見られる。
 */
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { describe, expect, test } from 'vitest';

const CHROMATIC =
	'red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose';
const PROPS =
	'bg|text|border|ring|divide|fill|stroke|from|via|to|outline|decoration|accent|caret|shadow|placeholder';

const RULES = [
	{
		name: '色の名前のクラス(役割のトークンを使う: bg-success-soft など)',
		pattern: new RegExp(`(?<![\\w-])(?:${PROPS})-(?:${CHROMATIC})-(?:50|[1-9]00|950)\\b`, 'g')
	},
	{
		name: '白・黒の面や枠(ダークで反転しない。面は bg-surface、枠は border-border、文字は text-default を使う)',
		pattern:
			/(?<![\w-])(?:bg|fill|border|divide|ring|stroke|from|via|to)-(?:white|black)(?![\w/-])|(?<![\w-])text-black(?![\w-])/g
	},
	{
		name: '任意の文字サイズ(text-2xs 以上の段を使う)',
		pattern: /(?<![\w-])text-\[\d+(?:\.\d+)?(?:px|rem|em)\]/g
	},
	{
		name: '決まりにない太さ(font-normal と font-bold だけ。フォントも 400 と 700 しか読み込まない)',
		pattern:
			/(?<![\w-])font-(?:thin|extralight|light|medium|semibold|extrabold|black|\[\d+\])(?![\w-])/g
	},
	{
		name: '動き続けるアニメーションは motion-safe: を付ける(視差効果を減らす設定の端末では止める)',
		pattern: /(?<![\w:-])animate-(?:spin|ping|pulse|bounce)(?![\w-])/g
	},
	{
		name: 'transition-all(動かすプロパティだけを指定する: transition-colors など)',
		pattern: /(?<![\w-])transition-all(?![\w-])/g
	},
	{
		name: '決まりにない角の丸み(rounded-container / element / control / full を使う)',
		pattern:
			/(?<![\w-])rounded(?:-[trblse]{1,2})?(?:-(?:xs|sm|md|lg|xl|2xl|3xl|none|\[[^\]]+\]))?(?![\w-])/g
	}
] as const;

/** 1つのファイルの中身から、決まりに反する書き方を探す */
function findViolations(source: string): { rule: string; line: number; match: string }[] {
	const found: { rule: string; line: number; match: string }[] = [];
	const lines = source.split('\n');
	lines.forEach((text, index) => {
		for (const rule of RULES) {
			for (const match of text.matchAll(rule.pattern)) {
				found.push({ rule: rule.name, line: index + 1, match: match[0] });
			}
		}
	});
	return found;
}

function sourceFiles(): string[] {
	return execFileSync('git', ['ls-files', 'src/*.svelte', 'src/*.ts'], { encoding: 'utf8' })
		.split('\n')
		.filter((file) => file && !/\.(test|spec)\.ts$/.test(file));
}

describe('design rules', () => {
	test('finds each kind of violation', () => {
		const sample = [
			'<div class="bg-amber-100 hover:text-emerald-700/80">',
			'<p class="text-[10px]">',
			'<span class="rounded-lg sm:rounded-t-xl">',
			'<i class="rounded border">',
			'<b class="font-semibold sm:font-medium">',
			'<svg class="animate-spin transition-all">',
			'<div class="bg-white text-black fill-white">'
		].join('\n');
		expect(findViolations(sample).map((v) => v.match)).toEqual([
			'bg-amber-100',
			'text-emerald-700',
			'text-[10px]',
			'rounded-lg',
			'rounded-t-xl',
			'rounded',
			'font-semibold',
			'font-medium',
			'animate-spin',
			'transition-all',
			'bg-white',
			'text-black',
			'fill-white'
		]);
	});

	test('allows the theme tokens and the neutral ramp', () => {
		const sample =
			'bg-success-soft text-warning border-court-a-border bg-zinc-100 bg-surface text-white bg-black/40 text-2xs rounded-element rounded-full rounded-t-container font-normal font-bold font-mono motion-safe:animate-spin motion-safe:animate-ping transition-colors';
		expect(findViolations(sample)).toEqual([]);
	});

	test('src keeps to the rules', () => {
		const violations = sourceFiles().flatMap((file) =>
			findViolations(readFileSync(file, 'utf8')).map(
				(v) => `${file}:${v.line} ${v.match} — ${v.rule}`
			)
		);
		expect(violations).toEqual([]);
	});
});
