<script lang="ts">
	import './layout.css';
	import favicon from '#lib/assets/favicon.svg';
	import { page, updated } from '$app/state';
	import { onNavigate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type { Component } from 'svelte';
	import type { LayoutProps } from './$types';
	import {
		House,
		Users,
		LayoutGrid,
		Trophy,
		List,
		Radio,
		Settings,
		Menu,
		X,
		ClipboardList,
		BookOpen
	} from '@lucide/svelte';
	import type { AccountType } from '#lib/server/auth/accountManagement.ts';
	import AccountTypeBadge from '#lib/components/AccountTypeBadge.svelte';
	import Footer from '#lib/components/Footer.svelte';
	import Logout from './logout.svelte';
	import ThemeSwitcher from '#lib/components/ThemeSwitcher.svelte';
	import { theme } from '#lib/theme/theme.svelte.ts';
	import { Toaster } from 'svelte-sonner';
	import { onDestroy, onMount, tick } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import { createPersistentLiveConnectionManager } from '#lib/realtime/persistentLiveConnectionManager.svelte.ts';
	import { setRealtimeConnectionManager } from '#lib/realtime/realtimeConnectionContext.ts';
	import { cn } from '#lib/utils/cn.ts';
	import { restorePreHydrationInput } from '#lib/utils/preHydrationInput.ts';

	let { data, children }: LayoutProps = $props();
	let drawerOpen = $state(false);
	let menuButton = $state<HTMLButtonElement>();
	let drawerCloseButton = $state<HTMLButtonElement>();
	// メニューは lg 未満でだけ出す。開いたまま画面を広げても、後ろの画面を操作できなくしない
	const desktop = new MediaQuery('(min-width: 64rem)', false);
	let drawerShown = $derived(drawerOpen && !desktop.current);
	const realtimeConnectionManager = createPersistentLiveConnectionManager();
	setRealtimeConnectionManager(realtimeConnectionManager);
	onDestroy(() => realtimeConnectionManager.closeAll());

	// ルートの onMount はページの部品が hydrate された後に呼ばれる。フォームの状態の初期化で
	// 入力欄の値がもう一度入れ直されるので、保留中の更新を反映し終えて(tick)から、
	// hydration 前に入力された値を戻し、hydration が終わった目印を付ける(e2e/hydration.ts が待つ)
	onMount(async () => {
		theme.load();
		await tick();
		restorePreHydrationInput();
		document.documentElement.dataset.hydrated = '';
	});

	// resolve() はルートの型ごとに引数が決まるので、ルートの union をまとめて渡せない。
	// 定義する時点で 1 つずつ resolve して、解決済みのパスを持たせる。
	type NavItem = {
		label: string;
		href: ReturnType<typeof resolve>;
		icon: Component;
		roles: AccountType[];
	};

	const navItems: NavItem[] = [
		{ label: 'ホーム', href: resolve('/'), icon: House, roles: ['admin'] },
		{ label: 'チーム', href: resolve('/teams'), icon: Users, roles: ['admin'] },
		{ label: '予選', href: resolve('/groups'), icon: LayoutGrid, roles: ['admin'] },
		{ label: '決勝', href: resolve('/finals'), icon: Trophy, roles: ['admin'] },
		{ label: '対戦管理', href: resolve('/ties'), icon: List, roles: ['admin'] },
		{
			label: 'ライブ',
			href: resolve('live'),
			icon: Radio,
			roles: ['admin', 'participant', 'team']
		},
		{
			label: 'オーダー/審判',
			href: resolve('/live/tasks'),
			icon: ClipboardList,
			roles: ['team']
		},
		{ label: '設定', href: resolve('/settings'), icon: Settings, roles: ['admin'] },
		{
			label: '使い方',
			href: resolve('docs'),
			icon: BookOpen,
			roles: ['admin', 'participant', 'team']
		}
	];

	function normalizeAccountType(role: string | undefined): AccountType {
		return role === 'admin' || role === 'participant' || role === 'team' ? role : 'participant';
	}

	let currentRole = $derived(
		normalizeAccountType(data.authProfile?.accountType ?? data.user?.role)
	);
	let visibleNavItems = $derived(navItems.filter((item) => item.roles.includes(currentRole)));
	let authPage = $derived(page.url.pathname.startsWith('/auth'));
	// 審判画面は得点の操作だけに集中させる(下の著作権表示は出さない)
	let refereePage = $derived(page.url.pathname.startsWith('/referee'));

	function isActive(href: NavItem['href']) {
		const pathname = page.url.pathname;
		// サーバーで描くとき resolve() は ./teams のような相対パスを返すので、今のページを基準に
		// 絶対パスに直して比べる。比べないと、読み込むたびに選択中の色が後から付く
		const target = new URL(href, page.url.href).pathname;
		if (target === '/') return pathname === '/';
		if (target === '/live')
			return pathname.startsWith('/live') && !pathname.startsWith('/live/tasks');

		return pathname === target || pathname.startsWith(`${target}/`);
	}

	// 開いたらメニューの中へ、閉じたら開くボタンへフォーカスを移す(キーボードと読み上げで迷わない)
	async function openDrawer() {
		drawerOpen = true;
		await tick();
		drawerCloseButton?.focus();
	}

	async function closeDrawer() {
		drawerOpen = false;
		// ヘッダーの inert が外れてから戻す(inert のままではフォーカスできない)
		await tick();
		menuButton?.focus();
	}

	function closeDrawerOnEscape(event: KeyboardEvent) {
		if (event.key === 'Escape' && drawerShown) void closeDrawer();
	}

	$effect(() => {
		if (updated.current) location.reload();
	});

	onNavigate((navigation) => {
		if (navigation.shallow && navigation.type === 'goto') return;
		if (!document.startViewTransition) return;
		return new Promise((resolve) => {
			document.startViewTransition(async () => {
				resolve();
				await navigation.complete;
			});
		});
	});
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

<svelte:window onkeydown={closeDrawerOnEscape} />

<Toaster richColors position="bottom-right" theme={theme.preference} />

{#if authPage}
	{@render children()}
{:else}
	<!-- Mobile header -->
	<header
		inert={drawerShown}
		class="sticky top-0 z-40 flex items-center justify-between border-b border-border bg-surface px-4 py-3 [view-transition-name:app-header] lg:hidden"
	>
		<span class="text-base font-bold text-default">東大リーグ団体戦</span>
		<button
			type="button"
			class="rounded-control p-1.5 text-muted-emphasis hover:bg-zinc-100"
			bind:this={menuButton}
			onclick={openDrawer}
			aria-label="メニューを開く"
			aria-expanded={drawerOpen}
			aria-controls="mobile-menu"
		>
			<Menu class="h-5 w-5" />
		</button>
	</header>

	<!-- Mobile drawer backdrop -->
	{#if drawerOpen}
		<!-- svelte-ignore a11y_click_events_have_key_events -->
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div class="fixed inset-0 z-40 bg-black/30 lg:hidden" onclick={closeDrawer}></div>
	{/if}

	<!-- Mobile slide-out drawer。閉じているあいだは画面の外にあるだけなので、inert で
	     キーボードや読み上げからも外す -->
	<aside
		id="mobile-menu"
		aria-label="メニュー"
		inert={!drawerOpen}
		class={cn(
			'fixed inset-y-0 left-0 z-50 w-64 transform overflow-y-auto bg-surface shadow-xl transition-transform duration-200 ease-in-out motion-reduce:transition-none lg:hidden',
			drawerOpen ? 'translate-x-0' : '-translate-x-full'
		)}
	>
		<div class="flex items-center justify-between border-b border-border px-4 py-4">
			<span class="text-base font-bold text-default">メニュー</span>
			<button
				type="button"
				class="rounded-control p-1.5 text-muted-foreground hover:bg-zinc-100"
				bind:this={drawerCloseButton}
				onclick={closeDrawer}
				aria-label="メニューを閉じる"
			>
				<X class="h-4 w-4" />
			</button>
		</div>
		{#if data.user}
			<div class="border-b border-border px-4 py-3">
				<div class="flex min-w-0 flex-col gap-1">
					<span class="truncate text-sm font-bold text-default">{data.user.name}</span>
					<div class="flex items-center gap-2">
						<span class="truncate text-xs text-muted-foreground">{data.user.accountId}</span>
						<AccountTypeBadge accountType={data.user.role} />
					</div>
				</div>
			</div>
		{/if}
		<nav aria-label="メニュー" class="flex flex-col gap-0.5 p-3">
			{#each visibleNavItems as item (item.href)}
				{const Icon = $derived(item.icon)}
				<a
					href={item.href}
					onclick={() => (drawerOpen = false)}
					aria-current={isActive(item.href) ? 'page' : undefined}
					class={cn(
						'flex items-center gap-3 rounded-element px-3 py-2.5 text-sm font-normal transition-colors',
						isActive(item.href) ? 'bg-zinc-950 text-zinc-50' : 'text-zinc-700 hover:bg-zinc-100'
					)}
				>
					<Icon class="h-4 w-4 shrink-0" />
					{item.label}
				</a>
			{/each}
		</nav>
		<ThemeSwitcher class="mx-3 mb-3" />
		<Logout />
	</aside>

	<!-- Desktop layout -->
	<!-- メニューを開いているあいだは、後ろの画面をキーボードや読み上げから外す -->
	<div inert={drawerShown} class="flex min-h-screen min-w-0 bg-zinc-50 lg:min-h-screen">
		<!-- Desktop sidebar -->
		<aside
			aria-label="サイドバー"
			class="fixed inset-y-0 left-0 hidden w-52 flex-col border-r border-border bg-surface [view-transition-name:app-sidebar] lg:flex"
		>
			<div class="border-b border-border px-4 py-5">
				<span class="block text-sm leading-tight font-bold text-default">メニュー</span>
			</div>
			{#if data.user}
				<div class="border-b border-border px-4 py-3">
					<div class="flex min-w-0 flex-col gap-1">
						<span class="truncate text-sm font-bold text-default">{data.user.name}</span>
						<div class="flex items-center gap-2">
							<span class="truncate text-xs text-muted-foreground">{data.user.accountId}</span>
							<AccountTypeBadge accountType={data.user.role} />
						</div>
					</div>
				</div>
			{/if}
			<nav aria-label="メニュー" class="flex flex-1 flex-col gap-0.5 overflow-y-auto p-3">
				{#each visibleNavItems as item (item.href)}
					{const Icon = $derived(item.icon)}
					<a
						href={item.href}
						aria-current={isActive(item.href) ? 'page' : undefined}
						class={cn(
							'flex items-center gap-3 rounded-element px-3 py-2.5 text-sm font-normal transition-colors',
							isActive(item.href) ? 'bg-zinc-950 text-zinc-50' : 'text-zinc-700 hover:bg-zinc-100'
						)}
					>
						<Icon class="h-4 w-4 shrink-0" />
						{item.label}
					</a>
				{/each}
			</nav>
			<ThemeSwitcher class="mx-3 mb-3" />
			<Logout />
		</aside>

		<!-- Main content -->
		<div class="flex min-w-0 flex-1 flex-col text-default lg:ml-52">
			<main class="min-w-0 flex-1 px-4 py-6 sm:px-6">
				<div class="mx-auto flex w-full max-w-7xl min-w-0 flex-col gap-4">
					{@render children()}
				</div>
			</main>
			{#if !refereePage}
				<Footer class="flex-0" />
			{/if}
		</div>
	</div>
{/if}
