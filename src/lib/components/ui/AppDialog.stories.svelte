<script module lang="ts">
	import { defineMeta } from '@storybook/sveltekit';
	import { expect, screen, userEvent, waitFor } from 'storybook/test';
	import AppButton from './AppButton.svelte';
	import AppDialog from './AppDialog.svelte';
	import AppInput from './AppInput.svelte';

	// ダイアログの枠。ConfirmDialog も、画面ごとの入力ダイアログもこれを使う
	const { Story } = defineMeta({
		title: 'UI/AppDialog',
		component: AppDialog,
		args: { title: '対戦を作成', size: 'md' },
		argTypes: { size: { control: 'inline-radio', options: ['sm', 'md', 'lg', 'xl'] } }
	});
</script>

<Story
	name="Form"
	play={async ({ canvas }) => {
		await userEvent.click(canvas.getByRole('button', { name: '開く' }));
		const dialog = await screen.findByRole('dialog', { name: '対戦を作成' });
		await expect(dialog).toBeVisible();
		await userEvent.click(screen.getByRole('button', { name: '閉じる' }));
		await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
	}}
>
	{#snippet template(args)}
		<AppDialog title={args.title} description={args.description} size={args.size}>
			{#snippet trigger(props)}
				<AppButton {...props}>開く</AppButton>
			{/snippet}
			<label class="grid gap-1">
				<span class="text-xs font-normal text-muted-emphasis">コード</span>
				<AppInput placeholder="A-1" />
			</label>
			{#snippet footer()}
				<AppButton variant="secondary">キャンセル</AppButton>
				<AppButton>作成</AppButton>
			{/snippet}
		</AppDialog>
	{/snippet}
</Story>

<Story name="Open on a phone" globals={{ viewport: { value: 'iphoneSe', isRotated: false } }}>
	{#snippet template(args)}
		<AppDialog
			open
			title={args.title}
			description="スマホでは左右に余白を残し、中身が長いときはダイアログの中でスクロールします。"
			size={args.size}
		>
			<div class="space-y-3">
				{#each [1, 2, 3, 4, 5, 6] as n (n)}
					<label class="grid gap-1">
						<span class="text-xs font-normal text-muted-emphasis">項目 {n}</span>
						<AppInput />
					</label>
				{/each}
			</div>
			{#snippet footer()}
				<AppButton variant="secondary">キャンセル</AppButton>
				<AppButton>作成</AppButton>
			{/snippet}
		</AppDialog>
	{/snippet}
</Story>
