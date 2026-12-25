<!--
@component
実行する前に確認する操作。ボタンを押すとダイアログが開き、確認すると onConfirm を呼ぶ。
-->
<script lang="ts">
	import AppButton from './AppButton.svelte';
	import AppDialog from './AppDialog.svelte';
	import { toast } from 'svelte-sonner';
	import { cn } from '#lib/utils/cn.ts';
	import { errorMessage } from '#lib/utils/errorMessage.ts';
	import type { HTMLFormAttributes } from 'svelte/elements';
	import { buttonStyles, type ButtonSize, type ButtonVariant } from './buttonStyles';

	let {
		formObj = undefined,
		hiddenFields = [],
		onConfirm = undefined,
		confirmPayload = undefined,
		triggerLabel,
		triggerVariant = 'primary',
		triggerSize = 'md',
		triggerFullWidth = false,
		triggerClass = '',
		disabled = false,
		title,
		description,
		confirmLabel = '実行する',
		confirmVariant = 'primary',
		confirmClass = '',
		children
	}: {
		/** onConfirm の代わりに、隠したフォームを送る(form action に送るとき) */
		formObj?:
			{ method: HTMLFormAttributes['method']; action: HTMLFormAttributes['action'] } | undefined;
		hiddenFields?: { name: string; value: string }[];
		/** 確認したときの処理。失敗(throw)したら理由をトーストで出す */
		onConfirm?: ((payload?: unknown) => void | Promise<void>) | undefined;
		confirmPayload?: (() => unknown | Promise<unknown>) | undefined;
		/** ダイアログを開くボタンの文字 */
		triggerLabel: string;
		triggerVariant?: ButtonVariant;
		triggerSize?: ButtonSize;
		triggerFullWidth?: boolean;
		triggerClass?: string;
		disabled?: boolean;
		title: string;
		description?: string;
		/** 確認ボタンの文字。「〜する」の形にする */
		confirmLabel?: string;
		confirmVariant?: ButtonVariant;
		confirmClass?: string;
		children?: import('svelte').Snippet;
	} = $props();

	let open = $state(false);
	let formEl: HTMLFormElement | undefined = $state();

	async function confirm() {
		const payload = confirmPayload ? await confirmPayload() : undefined;
		open = false;
		if (onConfirm) {
			// 失敗したら理由を出す(サーバーが error(400, '…') で断ったときなど)。
			// 呼び出し側で扱った失敗はここまで届かない
			try {
				await onConfirm(payload);
			} catch (err) {
				toast.error(errorMessage(err, '操作に失敗しました'));
			}
			return;
		}
		formEl?.requestSubmit();
	}

	function attachForm(node: HTMLFormElement) {
		formEl = node;
		return () => {
			if (formEl === node) formEl = undefined;
		};
	}

	let triggerStyles = $derived(
		cn(
			buttonStyles({ variant: triggerVariant, size: triggerSize }),
			triggerFullWidth && 'w-full',
			triggerClass
		)
	);
</script>

<AppDialog bind:open {title} {description} size="sm" closeButton={false}>
	{#snippet trigger(props)}
		<button {...props} type="button" class={triggerStyles} {disabled}>{triggerLabel}</button>
	{/snippet}
	{@render children?.()}
	{#snippet footer()}
		<AppButton type="button" variant="secondary" onclick={() => (open = false)}
			>キャンセル</AppButton
		>
		<AppButton type="button" onclick={confirm} variant={confirmVariant} class={confirmClass}>
			{confirmLabel}
		</AppButton>
	{/snippet}
</AppDialog>

{#if formObj}
	<form {@attach attachForm} {...formObj} class="hidden">
		{#each hiddenFields as field, index (`${field.name}-${index}`)}
			<input type="hidden" name={field.name} value={field.value} />
		{/each}
	</form>
{/if}
