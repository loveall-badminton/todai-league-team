import { error } from '@sveltejs/kit';
import { allDocs } from '#content-collections';
import type { PageServerLoad, EntryGenerator } from './$types';

// 開いたページの HTML と見出しだけを送る(Markdown の原文は送らない)
export const load: PageServerLoad = ({ params }) => {
	const slug = params.slug || '';
	const doc = allDocs.find((d) => d.slug === slug);
	if (!doc || doc.published === false) {
		error(404, `ページが見つかりません: ${slug}`);
	}
	const { title, description, html, headings } = doc;
	return { doc: { title, description, html, headings } };
};

export const entries: EntryGenerator = () => {
	return allDocs.filter((d) => d.published !== false).map((d) => ({ slug: d.slug }));
};
