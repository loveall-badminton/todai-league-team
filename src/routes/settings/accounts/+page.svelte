<script lang="ts">
	import { cn } from '#lib/utils/cn.ts';
	import { tableCell, tableHeadCell, tableStyles } from '#lib/components/ui/tableStyles.ts';
	import { errorMessage } from '#lib/utils/errorMessage.ts';
	import { refreshAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import AccountTypeBadge from '#lib/components/AccountTypeBadge.svelte';
	import AppButton from '#lib/components/ui/AppButton.svelte';
	import Card from '#lib/components/ui/Card.svelte';
	import ConfirmDialog from '#lib/components/ui/ConfirmDialog.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import { Pencil } from '@lucide/svelte';
	import type { SelectItem } from '#lib/types/ui.ts';
	import { toast } from 'svelte-sonner';
	import type { PageProps } from './$types';
	import { deleteAccount } from './accounts.remote';
	import { accountTypeValue, accountTypeIcon } from './accounts.helpers';
	import AccountCreateForm from './AccountCreateForm.svelte';
	import AccountEditDialog from './AccountEditDialog.svelte';

	let { data }: PageProps = $props();

	const accountTypeItems: SelectItem[] = [
		{ value: 'participant', label: '一般参加者' },
		{ value: 'team', label: 'チーム' },
		{ value: 'admin', label: '運営' }
	];
	let teamItems = $derived(
		data.teams.map((team): SelectItem => ({ value: team.id, label: team.name }))
	);

	function teamName(teamId: string | null | undefined) {
		return data.teams.find((team) => team.id === teamId)?.name ?? '';
	}

	let editOpen = $state(false);
	let editAccountId: string | null = $state(null);
	let editAccount = $derived(data.accounts.find((a) => a.id === editAccountId) ?? null);

	function openEdit(id: string) {
		editAccountId = id;
		editOpen = true;
	}

	const { table, headRow, row: tableRow } = tableStyles();
</script>

<svelte:head>
	<title>ユーザー管理 | 東大リーグ団体戦</title>
</svelte:head>

{#snippet headerActions()}
	<AppButton variant="secondary" href={resolve('settings')}>設定へ戻る</AppButton>
{/snippet}

<PageHeader eyebrow="設定" title="ユーザー管理" actions={headerActions} />

<Card>
	{#snippet header()}
		<h2 class="font-semibold text-default">アカウント発行</h2>
	{/snippet}

	<AccountCreateForm {accountTypeItems} {teamItems} />
</Card>

<section class="space-y-4">
	<div class="flex flex-wrap items-end justify-between gap-3">
		<div>
			<h2 class="font-semibold text-default">発行済みアカウント</h2>
			<p class="mt-1 text-sm text-muted-foreground">
				ログインID、権限、チーム紐づけを一覧で確認できます。
			</p>
		</div>
	</div>

	{#if data.accounts.length}
		<Card class="overflow-hidden" flush>
			<table class={table()}>
				<thead>
					<tr class={headRow()}>
						<th class={tableHeadCell()}>アカウント</th>
						<th class={tableHeadCell({ class: 'hidden sm:table-cell' })}>種別</th>
						<th class={tableHeadCell({ class: 'hidden md:table-cell' })}>チーム</th>
						<th class={tableHeadCell({ align: 'right' })}>操作</th>
					</tr>
				</thead>
				<tbody>
					{#each data.accounts as account (account.id)}
						{const accountType = $derived(accountTypeValue(account))}
						{const AccountIcon = $derived(accountTypeIcon(accountType))}
						<tr class={cn(tableRow(), 'hover:bg-zinc-50/60')}>
							<td class={tableCell()}>
								<div class="flex items-center gap-2.5">
									<div
										class="flex h-7 w-7 shrink-0 items-center justify-center rounded-control bg-zinc-100 text-muted-foreground"
									>
										<AccountIcon class="h-3.5 w-3.5" />
									</div>
									<div class="min-w-0">
										<p class="truncate font-mono text-sm font-semibold text-default">
											{account.accountId}
										</p>
										<p class="truncate text-xs text-muted-foreground">{account.name}</p>
									</div>
								</div>
							</td>

							<td class={tableCell({ class: 'hidden sm:table-cell' })}
								><AccountTypeBadge {accountType} /></td
							>

							<td class={tableCell({ class: 'hidden md:table-cell' })}>
								<span class="text-xs text-muted-emphasis"
									>{teamName(account.profile?.teamId) || '—'}</span
								>
							</td>
							<td class={tableCell()}>
								<div class="flex items-center justify-end gap-3">
									<AppButton variant="secondary" size="sm" onclick={() => openEdit(account.id)}>
										<Pencil class="h-3.5 w-3.5" />
										編集
									</AppButton>
									<ConfirmDialog
										onConfirm={async () => {
											try {
												await deleteAccount({ userId: account.id });
												await refreshAll();
												toast.success('アカウントを削除しました');
											} catch (e) {
												toast.error(errorMessage(e, 'アカウントの削除に失敗しました'));
											}
										}}
										triggerLabel="削除"
										triggerVariant="dangerLink"
										triggerSize="sm"
										title="アカウントを削除しますか"
										description={`${account.accountId} はログインできなくなります。`}
										confirmVariant="danger"
										confirmLabel="削除する"
									/>
								</div>
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</Card>
	{:else}
		<EmptyState message="アカウントはまだありません。" />
	{/if}
</section>

<AccountEditDialog bind:open={editOpen} {editAccount} {accountTypeItems} {teamItems} />
