<!--
	お知らせの枠。説明・注意・失敗などを、画面の流れの中に出す。
	一時的な結果はトースト(svelte-sonner)、ここは画面に残しておく情報に使う。
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { CircleCheck, Info, ShieldAlert, TriangleAlert } from '@lucide/svelte';
	import { cn } from '#lib/utils/cn.ts';
	import { noticeStyles, type NoticeTone } from './noticeStyles';

	let {
		tone = 'info',
		icon = true,
		class: className = '',
		children
	}: {
		/** 役割。warning は運営の対応が要ること、danger は失敗や取り返しのつかないこと */
		tone?: NoticeTone;
		/** 先頭のアイコン。中に操作ボタンなどを並べるときは false にしてもよい */
		icon?: boolean;
		class?: string;
		children: Snippet;
	} = $props();

	const icons = {
		neutral: Info,
		info: Info,
		success: CircleCheck,
		warning: TriangleAlert,
		danger: ShieldAlert
	} as const;
	let Icon = $derived(icons[tone]);
</script>

<div class={cn(noticeStyles({ tone }), className)}>
	{#if icon}
		<Icon class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
	{/if}
	<div class="min-w-0 flex-1">
		{@render children()}
	</div>
</div>
