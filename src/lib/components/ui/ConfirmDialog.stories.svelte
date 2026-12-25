<script module lang="ts">
	import { defineMeta } from '@storybook/sveltekit';
	import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test';
	import ConfirmDialog from './ConfirmDialog.svelte';
	import { BUTTON_VARIANTS } from '../../../stories/designCatalog';

	// 実行する前に確認する操作。onConfirm が失敗したら、理由をトーストで出す
	const { Story } = defineMeta({
		title: 'UI/ConfirmDialog',
		component: ConfirmDialog,
		args: {
			triggerLabel: '運営承認',
			title: '試合結果を承認しますか？',
			description: '承認すると結果が確定し、審判画面では操作できなくなります。',
			confirmLabel: '運営承認する',
			triggerVariant: 'successSoft',
			confirmVariant: 'success',
			onConfirm: fn()
		},
		argTypes: {
			triggerVariant: { control: 'select', options: BUTTON_VARIANTS },
			confirmVariant: { control: 'select', options: BUTTON_VARIANTS }
		}
	});
</script>

<Story
	name="Confirm"
	play={async ({ args, canvas }) => {
		await userEvent.click(canvas.getByRole('button', { name: '運営承認' }));
		const dialog = await screen.findByRole('dialog', { name: '試合結果を承認しますか？' });
		await userEvent.click(within(dialog).getByRole('button', { name: '運営承認する' }));
		await waitFor(() => expect(args.onConfirm).toHaveBeenCalledOnce());
	}}
>
	{#snippet template(args)}
		<ConfirmDialog
			triggerLabel={args.triggerLabel}
			title={args.title}
			description={args.description}
			confirmLabel={args.confirmLabel}
			triggerVariant={args.triggerVariant}
			confirmVariant={args.confirmVariant}
			onConfirm={args.onConfirm}
		/>
	{/snippet}
</Story>

<!-- サーバーに拒否されたときは、ダイアログを閉じて理由をトーストで出す -->
<Story
	name="Refused by the server"
	args={{
		onConfirm: fn(async () => {
			throw new Error('試合確定には審判名、勝者確認、運営承認の3点が必要です');
		})
	}}
	play={async ({ canvas }) => {
		await userEvent.click(canvas.getByRole('button', { name: '運営承認' }));
		const dialog = await screen.findByRole('dialog');
		await userEvent.click(within(dialog).getByRole('button', { name: '運営承認する' }));
		await expect(await screen.findByText(/3点が必要です/)).toBeInTheDocument();
	}}
>
	{#snippet template(args)}
		<ConfirmDialog
			triggerLabel={args.triggerLabel}
			title={args.title}
			description={args.description}
			confirmLabel={args.confirmLabel}
			triggerVariant={args.triggerVariant}
			confirmVariant={args.confirmVariant}
			onConfirm={args.onConfirm}
		/>
	{/snippet}
</Story>

<!-- 取り返しのつかない操作は、文字だけのボタンを離して置き、確認ボタンを danger にする -->
<Story name="Destructive">
	{#snippet template(args)}
		<ConfirmDialog
			triggerLabel="対戦を削除"
			triggerVariant="dangerLink"
			title="この対戦を削除しますか？"
			description="オーダーと試合の記録もすべて消えます。元に戻せません。"
			confirmLabel="削除する"
			confirmVariant="danger"
			onConfirm={args.onConfirm}
		/>
	{/snippet}
</Story>
