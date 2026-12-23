import { describe, expect, test } from 'vitest';
import { LiveCollection } from './liveCollection.svelte';

interface Row {
	id: string;
	score: string;
	note?: string;
	lastSeqNo: number;
}

function collectionOf(server: { items: Row[] }) {
	return new LiveCollection<Row>({
		getServerItems: () => server.items,
		getId: (row) => row.id,
		getVersion: (row) => row.lastSeqNo
	});
}

describe('LiveCollection', () => {
	test('shows the server rows when there is no patch', () => {
		const server: { items: Row[] } = { items: [{ id: 'a', score: '0-0', lastSeqNo: 1 }] };
		expect(collectionOf(server).items).toEqual(server.items);
	});

	test('overlays a patch that is newer than the server row', () => {
		const rows = collectionOf({ items: [{ id: 'a', score: '0-0', lastSeqNo: 1 }] });
		expect(rows.apply('a', { score: '1-0', lastSeqNo: 2 })).toBe('applied');
		expect(rows.items[0]).toEqual({ id: 'a', score: '1-0', lastSeqNo: 2 });
		expect(rows.version('a')).toBe(2);
	});

	test('ignores a patch older than what it already shows', () => {
		const rows = collectionOf({ items: [{ id: 'a', score: '0-0', lastSeqNo: 1 }] });
		rows.apply('a', { score: '2-0', lastSeqNo: 3 });
		expect(rows.apply('a', { score: '1-0', lastSeqNo: 2 })).toBe('ignore');
		expect(rows.items[0].score).toBe('2-0');
	});

	test('ignores a patch for a row that is not in the list', () => {
		const rows = collectionOf({ items: [{ id: 'a', score: '0-0', lastSeqNo: 1 }] });
		expect(rows.has('zzz')).toBe(false);
		expect(rows.apply('zzz', { score: '1-0', lastSeqNo: 2 })).toBe('ignore');
		expect(rows.patchCount).toBe(0);
	});

	test('keeps a newer patch when a refetch returns older data', () => {
		// キャッシュに当たって古い結果が返っても、表示が巻き戻らない
		const server: { items: Row[] } = { items: [{ id: 'a', score: '0-0', lastSeqNo: 1 }] };
		const rows = collectionOf(server);
		rows.apply('a', { score: '3-0', lastSeqNo: 4 });
		server.items = [{ id: 'a', score: '1-0', lastSeqNo: 2 }];
		rows.prune();
		expect(rows.items[0].score).toBe('3-0');
		expect(rows.patchCount).toBe(1);
	});

	test('switches back to the server row once it catches up, and prune drops the patch', () => {
		const server: { items: Row[] } = { items: [{ id: 'a', score: '0-0', lastSeqNo: 1 }] };
		const rows = collectionOf(server);
		rows.apply('a', { score: '1-0', lastSeqNo: 2 });
		server.items = [{ id: 'a', score: '1-0', note: 'from server', lastSeqNo: 2 }];
		expect(rows.items[0].note).toBe('from server');
		rows.prune();
		expect(rows.patchCount).toBe(0);
	});

	test('does not revive fields from a patch the server has overtaken', () => {
		const server: { items: Row[] } = { items: [{ id: 'a', score: '0-0', lastSeqNo: 1 }] };
		const rows = collectionOf(server);
		rows.apply('a', { score: '1-0', note: 'old', lastSeqNo: 2 });
		server.items = [{ id: 'a', score: '2-0', note: 'server', lastSeqNo: 3 }];
		rows.apply('a', { score: '3-0', lastSeqNo: 4 });
		expect(rows.items[0]).toEqual({ id: 'a', score: '3-0', note: 'server', lastSeqNo: 4 });
	});

	test('merges successive patches for the same row', () => {
		const rows = collectionOf({ items: [{ id: 'a', score: '0-0', lastSeqNo: 1 }] });
		rows.apply('a', { note: 'n', lastSeqNo: 2 });
		rows.apply('a', { score: '1-0', lastSeqNo: 3 });
		expect(rows.items[0]).toEqual({ id: 'a', score: '1-0', note: 'n', lastSeqNo: 3 });
	});
});
