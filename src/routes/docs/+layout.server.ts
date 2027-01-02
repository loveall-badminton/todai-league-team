import { allDocs } from '#content-collections';
import type { LayoutServerLoad } from './$types';

function category(path: string) {
	if (path.startsWith('admin')) return 'admin';
	if (path.startsWith('referee')) return 'referee';
	if (path.startsWith('team')) return 'team';
	if (path.startsWith('public')) return 'public';
	return 'intro';
}

function sortDocs<T extends { order?: number }>(docs: T[]): T[] {
	return [...docs].sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
}

// サーバーで読み、目次に要る題と slug だけを送る。allDocs には全ページの原文と HTML が入っているので、
// ブラウザ側の load で読むと全ページ分が JS に入る
export const load: LayoutServerLoad = () => {
	const all = allDocs
		.filter((d) => d.published !== false)
		.map((d) => ({ ...d, _cat: category(d._meta.path) }));
	const toc = (docs: typeof all) => sortDocs(docs).map(({ title, slug }) => ({ title, slug }));

	const sections = [
		{ title: 'はじめに', docs: toc(all.filter((d) => d._cat === 'intro')) },
		{ title: '出場チームマニュアル', docs: toc(all.filter((d) => d._cat === 'team')) },
		{ title: '観戦者向け', docs: toc(all.filter((d) => d._cat === 'public')) },
		{ title: '管理者マニュアル', docs: toc(all.filter((d) => d._cat === 'admin')) },
		{ title: '審判マニュアル', docs: toc(all.filter((d) => d._cat === 'referee')) }
	].filter((s) => s.docs.length > 0);

	return { sections };
};
