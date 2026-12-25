import { describe, expect, test } from 'vitest';
import { tableCell, tableHeadCell, tableStyles } from './tableStyles';

describe('tableStyles', () => {
	test('rows are divided by a thin line, the last row has none', () => {
		expect(tableStyles().row()).toContain('border-b');
		expect(tableStyles().row()).toContain('last:border-0');
	});

	test('cells are tight on phones and wider from sm up', () => {
		expect(tableCell()).toContain('px-2');
		expect(tableCell()).toContain('sm:px-4');
	});

	test('a compact cell is narrower', () => {
		const classes = tableCell({ compact: true });
		expect(classes).toContain('px-1');
		expect(classes).not.toContain('sm:px-4');
	});

	test('a header cell can be centred and take its own width', () => {
		const classes = tableHeadCell({ align: 'center', class: 'w-12' });
		expect(classes).toContain('text-center');
		expect(classes).not.toContain('text-left');
		expect(classes).toContain('w-12');
	});
});
