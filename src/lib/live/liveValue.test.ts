import { describe, expect, test } from 'vitest';
import { LiveValue } from './liveValue.svelte';

interface Value {
	seqNo: number;
	label: string;
}

function liveValueOf(server: { value: Value }) {
	return new LiveValue<Value, Value>({
		getServerValue: () => server.value,
		getVersion: (value) => value.seqNo,
		apply: (payload, current) => {
			if (payload.seqNo <= current.seqNo) return null;
			if (payload.seqNo !== current.seqNo + 1) return 'refresh';
			return payload;
		}
	});
}

describe('LiveValue', () => {
	test('shows the server value at first', () => {
		const server = { value: { seqNo: 1, label: 'server' } };
		expect(liveValueOf(server).value).toEqual(server.value);
	});

	test('shows an applied payload while it is newer than the server value', () => {
		const live = liveValueOf({ value: { seqNo: 1, label: 'server' } });
		expect(live.apply({ seqNo: 2, label: 'local' })).toBe('applied');
		expect(live.value.label).toBe('local');
	});

	test('reports refresh and ignore without changing the value', () => {
		const live = liveValueOf({ value: { seqNo: 1, label: 'server' } });
		expect(live.apply({ seqNo: 1, label: 'dup' })).toBe('ignore');
		expect(live.apply({ seqNo: 5, label: 'gap' })).toBe('refresh');
		expect(live.value.label).toBe('server');
	});

	test('returns to the server value once the server catches up', () => {
		const server = { value: { seqNo: 1, label: 'server' } };
		const live = liveValueOf(server);
		live.apply({ seqNo: 2, label: 'local' });
		server.value = { seqNo: 2, label: 'server again' };
		expect(live.value.label).toBe('server again');
	});

	test('applies to the value it shows, not to a local value the server overtook', () => {
		const server = { value: { seqNo: 1, label: 'server' } };
		const live = liveValueOf(server);
		live.apply({ seqNo: 2, label: 'local' });
		server.value = { seqNo: 3, label: 'server' };
		// 古い手元の値(2)に足すと 4 は飛びに見えるが、いま見せている 3 にはつながる
		expect(live.apply({ seqNo: 4, label: 'next' })).toBe('applied');
		expect(live.value.label).toBe('next');
	});
});
