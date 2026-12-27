<!--
@component
ダイアログの枠(bits-ui の Dialog)。タイトルは必須で、読み上げでダイアログの名前になる。
見出しの行を作り込みたいときは header に渡す。その場合、title は見た目には出ず読み上げ用として残る。
-->
<script lang="ts">
	import PhraseText from './PhraseText.svelte';
	import type { Snippet } from 'svelte';
	import { Dialog } from 'bits-ui';
	import DialogCloseButton from './DialogCloseButton.svelte';
	import { dialogStyles, type DialogSize } from './dialogStyles';

	let {
		open = $bindable(false),
		onOpenChange,
		title,
		description,
		size = 'md',
		closeButton = true,
		trigger,
		header,
		footer,
		children
	}: {
		open?: boolean;
		/** 開閉したときに呼ばれる。開くときに入力欄を初期化するのに使う */
		onOpenChange?: (open: boolean) => void;
		/** ダイアログの名前。読み上げに使われる */
		title: string;
		description?: string;
		/** sm は確認だけ、md は入力欄が数個、xl は入力欄が多い運営画面向け */
		size?: DialogSize;
		/** 右上の閉じるボタン。確認ダイアログのようにキャンセルボタンがあるなら false */
		closeButton?: boolean;
		/** 開くボタン。受け取った props をボタンにそのまま渡す。無ければ open で開く */
		trigger?: Snippet<[Record<string, unknown>]>;
		/** 見出しの行を作り込むときに使う。指定しても title は読み上げ用として残る */
		header?: Snippet;
		/** 下に右寄せで並べるボタン */
		footer?: Snippet;
		children?: Snippet;
	} = $props();

	let styles = $derived(dialogStyles({ size }));
</script>

<Dialog.Root bind:open {onOpenChange}>
	{#if trigger}
		<Dialog.Trigger>
			{#snippet child({ props })}
				{@render trigger(props)}
			{/snippet}
		</Dialog.Trigger>
	{/if}
	<Dialog.Portal>
		<Dialog.Overlay class={styles.overlay()} />
		<Dialog.Content class={styles.content()}>
			<div class="mb-4 flex items-start justify-between gap-3">
				<div class="min-w-0">
					{#if header}
						{@render header()}
						<Dialog.Title class="sr-only">{title}</Dialog.Title>
					{:else}
						<Dialog.Title class={styles.title()}><PhraseText text={title} /></Dialog.Title>
					{/if}
					{#if description}
						<Dialog.Description class={styles.description()}
							><PhraseText text={description} /></Dialog.Description
						>
					{/if}
				</div>
				{#if closeButton}
					<DialogCloseButton class="-mt-1 -mr-1 shrink-0" />
				{/if}
			</div>
			{@render children?.()}
			{#if footer}
				<div class="mt-6 flex justify-end gap-2">{@render footer()}</div>
			{/if}
		</Dialog.Content>
	</Dialog.Portal>
</Dialog.Root>
