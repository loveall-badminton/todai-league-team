<!--
@component
日本語の文を、文節の切れ目でだけ折り返す(BudouX)。「進行中の試合はあり/ません」のように語の途中で行が分かれないようにする。見出し・説明・空のときの文など、折り返しが目立つ短い文に使う。
-->
<script lang="ts">
	import { splitPhrases } from '#lib/utils/phrases.ts';

	let {
		text
	}: {
		/** 折り返したい文 */
		text: string;
	} = $props();

	let phrases = $derived(splitPhrases(text));
</script>

<!-- 区切りのあいだに空白が入らないよう、1 行で書く -->
<!-- prettier-ignore -->
<span class="break-keep wrap-anywhere">{#each phrases as phrase, i (i)}{#if i > 0}<wbr />{/if}{phrase}{/each}</span>
