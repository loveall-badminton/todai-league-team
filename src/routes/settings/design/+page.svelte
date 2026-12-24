<!--
	デザインの決まりと部品の見本。運営だけが開ける。
	決まりは src/routes/layout.css の @theme、守れているかは src/lib/designRules.test.ts が調べる。
-->
<script lang="ts">
	import { resolve } from '$app/paths';
	import AppButton from '#lib/components/ui/AppButton.svelte';
	import AppInput from '#lib/components/ui/AppInput.svelte';
	import AppTabs from '#lib/components/ui/AppTabs.svelte';
	import Badge from '#lib/components/ui/Badge.svelte';
	import Card from '#lib/components/ui/Card.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import LinkCard from '#lib/components/ui/LinkCard.svelte';
	import Notice from '#lib/components/ui/Notice.svelte';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import StatusBadge from '#lib/components/StatusBadge.svelte';
	import {
		matchStatusLabel,
		rubberStatusLabel,
		submissionStatusLabel,
		tieStatusLabel
	} from '#lib/domain/tokyoLeagueLabels.ts';
	import { statusTone } from '#lib/utils/statusTone.ts';
	import {
		BADGE_TONES,
		BADGE_VARIANTS,
		BUTTON_SIZES,
		BUTTON_VARIANTS,
		NOTICE_TONES,
		RADII,
		STATUS_GROUPS,
		TEXT_TOKENS,
		TONE_STEP_NAMES,
		TONE_SWATCHES,
		TYPE_SCALE
	} from './designCatalog';

	const labelOf = {
		tie: tieStatusLabel,
		rubber: rubberStatusLabel,
		match: matchStatusLabel,
		submission: submissionStatusLabel
	} as const;

	let tab = $state('a');
</script>

<svelte:head>
	<title>デザインの決まり | 東大リーグ団体戦</title>
</svelte:head>

<PageHeader
	eyebrow="設定"
	title="デザインの決まり"
	description="画面を作るときの色・文字・角の丸みと、共通の部品の見本です。"
/>

<Notice>
	色は役割の名前(success、warning など)で指定し、amber や emerald
	のような色の名前のクラスは使いません。
	決まりの外の書き方は、ユニットテスト(designRules.test.ts)で止まります。Tab
	キーで移動すると、操作できる部品に青い枠が出ます。
</Notice>

<!-- Colour -->
<Card>
	{#snippet header()}
		<h2 class="text-base font-semibold text-default">色(役割)</h2>
	{/snippet}
	<div class="overflow-x-auto">
		<table class="w-full text-sm">
			<thead>
				<tr class="text-left text-xs text-muted">
					<th class="py-2 pr-4 font-medium">役割</th>
					{#each TONE_STEP_NAMES as step (step)}
						<th class="px-2 py-2 font-medium">{step}</th>
					{/each}
					<th class="py-2 pl-4 font-medium">使いどころ</th>
				</tr>
			</thead>
			<tbody>
				{#each TONE_SWATCHES as tone (tone.name)}
					<tr class="border-t border-border-subtle">
						<td class="py-2 pr-4 font-mono text-xs">{tone.name}</td>
						{#each tone.steps as step (step)}
							<td class="px-2 py-2">
								<div
									class="h-8 w-16 rounded-control border border-border-subtle {step}"
									title={step}
								></div>
							</td>
						{/each}
						<td class="py-2 pl-4 text-muted-foreground">{tone.use}</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
	<p class="mt-3 text-xs text-muted-foreground">
		X は文字とアイコン、X-bg は淡い背景、X-soft はバッジの背景、X-border は枠線、X-solid
		は白い文字をのせる塗りつぶしです。灰色は zinc の段と、下の文字の色を使います。
	</p>
	<div class="mt-4 grid gap-2 sm:grid-cols-2">
		{#each TEXT_TOKENS as token (token.className)}
			<p class="text-sm {token.className}">
				<span class="font-mono text-xs">{token.className}</span> — {token.use}
			</p>
		{/each}
	</div>
</Card>

<!-- Type and radius -->
<div class="grid gap-4 lg:grid-cols-2">
	<Card>
		{#snippet header()}
			<h2 class="text-base font-semibold text-default">文字サイズ</h2>
		{/snippet}
		<div class="space-y-2">
			{#each TYPE_SCALE as size (size)}
				<p class="{size} text-default">
					<span class="inline-block w-24 font-mono text-xs text-muted">{size}</span>東大リーグ 15–11
				</p>
			{/each}
		</div>
		<p class="mt-3 text-xs text-muted-foreground">
			text-2xs(11px)より小さい文字は、屋外で読めないので使いません。
		</p>
	</Card>
	<Card>
		{#snippet header()}
			<h2 class="text-base font-semibold text-default">角の丸み</h2>
		{/snippet}
		<div class="grid grid-cols-2 gap-3">
			{#each RADII as radius (radius.className)}
				<div class="flex items-center gap-3">
					<div class="size-12 shrink-0 border border-zinc-300 bg-zinc-100 {radius.className}"></div>
					<div>
						<p class="font-mono text-xs">{radius.className}</p>
						<p class="text-xs text-muted-foreground">{radius.use}</p>
					</div>
				</div>
			{/each}
		</div>
	</Card>
</div>

<!-- Status -->
<Card>
	{#snippet header()}
		<h2 class="text-base font-semibold text-default">状態のバッジ(StatusBadge)</h2>
	{/snippet}
	<p class="mb-4 text-sm text-muted-foreground">
		状態はまず statusTone
		で6つのトーンに分け、色はトーンから決まります。進行中だけ塗りつぶし、黄色は運営の対応待ちです。
	</p>
	<div class="space-y-3">
		{#each STATUS_GROUPS as group (group.name)}
			<div class="flex flex-wrap items-center gap-2">
				<span class="w-24 shrink-0 text-xs font-medium text-muted">{group.name}</span>
				{#each group.statuses as status (status)}
					<span class="inline-flex items-center gap-1" title="{status} → {statusTone(status)}">
						<StatusBadge {status} label={labelOf[group.kind](status)} />
					</span>
				{/each}
			</div>
		{/each}
	</div>
</Card>

<!-- Badge -->
<Card>
	{#snippet header()}
		<h2 class="text-base font-semibold text-default">バッジ(Badge)</h2>
	{/snippet}
	<div class="space-y-3">
		{#each BADGE_VARIANTS as variant (variant)}
			<div class="flex flex-wrap items-center gap-2">
				<span class="w-24 shrink-0 font-mono text-xs text-muted">{variant}</span>
				{#each BADGE_TONES as tone (tone)}
					<Badge {tone} {variant}>{tone}</Badge>
				{/each}
			</div>
		{/each}
	</div>
</Card>

<!-- Buttons -->
<Card>
	{#snippet header()}
		<h2 class="text-base font-semibold text-default">ボタン(AppButton)</h2>
	{/snippet}
	<div class="space-y-3">
		{#each BUTTON_VARIANTS as variant (variant)}
			<div class="flex flex-wrap items-center gap-2">
				<span class="w-24 shrink-0 font-mono text-xs text-muted">{variant}</span>
				{#each BUTTON_SIZES as size (size)}
					<AppButton {variant} {size} type="button">{size}</AppButton>
				{/each}
				<AppButton {variant} type="button" disabled>無効</AppButton>
			</div>
		{/each}
	</div>
	<p class="mt-3 text-xs text-muted-foreground">
		確認が要る操作は ConfirmDialog、取り返しのつかない操作は danger か dangerLink
		にして、ほかの操作から離して置きます。
	</p>
</Card>

<!-- Notice -->
<Card>
	{#snippet header()}
		<h2 class="text-base font-semibold text-default">お知らせの枠(Notice)</h2>
	{/snippet}
	<div class="space-y-2">
		{#each NOTICE_TONES as tone (tone)}
			<Notice {tone}
				><span class="font-mono text-xs">{tone}</span> — 画面に残しておく説明や注意</Notice
			>
		{/each}
	</div>
	<p class="mt-3 text-xs text-muted-foreground">
		一時的な結果(保存した・失敗した)はトーストで知らせ、Notice は使いません。
	</p>
</Card>

<!-- Rows and frames -->
<div class="grid gap-4 lg:grid-cols-2">
	<Card>
		{#snippet header()}
			<h2 class="text-base font-semibold text-default">カード型の行(LinkCard)</h2>
		{/snippet}
		<div class="space-y-2">
			<LinkCard href={resolve('/settings/design')}>
				<span class="text-sm font-medium">neutral</span>
				<span class="text-xs text-muted-foreground">ふつうの一覧</span>
			</LinkCard>
			<LinkCard tone="warning" href={resolve('/settings/design')}>
				<span class="text-sm font-medium">warning</span>
				<span class="text-xs text-warning">対応待ち</span>
			</LinkCard>
			<LinkCard tone="success" href={resolve('/settings/design')}>
				<span class="text-sm font-medium">success</span>
				<span class="text-xs text-success">済んだもの</span>
			</LinkCard>
		</div>
	</Card>
	<Card>
		{#snippet header()}
			<h2 class="text-base font-semibold text-default">そのほか</h2>
		{/snippet}
		<div class="space-y-4">
			<AppTabs
				bind:value={tab}
				items={[
					{ value: 'a', label: 'すべて', count: 30 },
					{ value: 'b', label: '進行中', count: 2 }
				]}
			/>
			<AppInput placeholder="入力欄(AppInput)" aria-label="入力欄の見本" />
			<AppInput value="エラーのとき" aria-invalid="true" aria-label="エラーの入力欄の見本" />
			<EmptyState message="空のとき(EmptyState)" />
		</div>
	</Card>
</div>
