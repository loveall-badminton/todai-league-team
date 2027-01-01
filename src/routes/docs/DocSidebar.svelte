<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { cn } from '#lib/utils/cn.ts';

	let {
		sections,
		onNavigate
	}: {
		sections: { title: string; docs: { title: string; slug: string }[] }[];
		onNavigate?: () => void;
	} = $props();

	function isActive(slug: string) {
		const pathname = page.url.pathname;
		const base = '/docs';
		const target = slug ? `${base}/${slug}` : base;
		return pathname === target || pathname.startsWith(`${target}/`);
	}
</script>

<nav aria-label="使い方の目次" class="flex flex-col gap-0.5">
	{#each sections as section (section.title)}
		<div class="mt-5 first:mt-0">
			<p class="px-3 text-xs font-bold tracking-tight text-muted-foreground uppercase">
				{section.title}
			</p>
			<div class="mt-1.5 flex flex-col gap-0.5">
				{#each section.docs as doc (doc.slug)}
					<a
						href={doc.slug ? resolve('/docs/[...slug]', { slug: doc.slug }) : resolve('docs')}
						onclick={onNavigate}
						aria-current={isActive(doc.slug) ? 'page' : undefined}
						class={cn(
							'block rounded-control px-3 py-1.5 text-sm transition-colors',
							isActive(doc.slug)
								? 'bg-zinc-100 font-normal text-zinc-900'
								: 'text-zinc-600 hover:bg-zinc-50 hover:text-zinc-800'
						)}
					>
						{doc.title}
					</a>
				{/each}
			</div>
		</div>
	{/each}
</nav>
