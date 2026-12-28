<!--
	デザインルール(src/routes/layout.css の @theme)の見本。
	ルールから外れた書き方をすると src/lib/designRules.test.ts が失敗する。
-->
<script module lang="ts">
	import { defineMeta } from '@storybook/sveltekit';
	import {
		FONT_WEIGHTS,
		RADII,
		TEXT_TOKENS,
		TONE_STEP_NAMES,
		TONE_SWATCHES,
		TYPE_SCALE
	} from './designCatalog';

	const { Story } = defineMeta({ title: 'Foundations', tags: ['!autodocs'] });
</script>

<!-- 色は役割の名前で指定し、amber や emerald のような色の名前のクラスは使わない -->
<Story name="Colour">
	{#snippet template()}
		<div class="overflow-x-auto">
			<table class="text-sm">
				<thead>
					<tr class="text-left text-xs text-muted">
						<th class="py-2 pr-4 font-normal">役割</th>
						{#each TONE_STEP_NAMES as step (step)}
							<th class="px-2 py-2 font-normal">{step}</th>
						{/each}
						<th class="py-2 pl-4 font-normal">使いどころ</th>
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
		<p class="mt-3 max-w-2xl text-xs text-muted-foreground">
			X は文字とアイコン、X-bg は淡い背景、X-soft はバッジの背景、X-border は枠線、X-solid
			は白い文字をのせる塗りつぶし。灰色は zinc の段と、次の文字の色を使う。
		</p>
		<div class="mt-4 space-y-1">
			{#each TEXT_TOKENS as token (token.className)}
				<p class="text-sm {token.className}">
					<span class="font-mono text-xs">{token.className}</span> — {token.use}
				</p>
			{/each}
		</div>
	{/snippet}
</Story>

<!-- text-2xs(11px)より小さい文字は、屋外で読めないので使わない -->
<Story name="Type">
	{#snippet template()}
		<div class="space-y-2">
			{#each TYPE_SCALE as size (size)}
				<p class="{size} text-default">
					<span class="inline-block w-24 font-mono text-xs text-muted">{size}</span>東大リーグ 15–11
				</p>
			{/each}
		</div>
	{/snippet}
</Story>

<!-- 太さは 400 と 700 の 2 段だけ。その間や、より太い段は使わない -->
<Story name="Weight">
	{#snippet template()}
		<div class="space-y-2">
			{#each FONT_WEIGHTS as weight (weight.className)}
				<p class="text-base text-default {weight.className}">
					<span class="inline-block w-28 font-mono text-xs font-normal text-muted">
						{weight.className}
					</span>東大リーグ 15–11
					<span class="text-xs font-normal text-muted-foreground">{weight.use}</span>
				</p>
			{/each}
		</div>
	{/snippet}
</Story>

<Story name="Radius">
	{#snippet template()}
		<div class="grid max-w-md grid-cols-2 gap-4">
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
	{/snippet}
</Story>
