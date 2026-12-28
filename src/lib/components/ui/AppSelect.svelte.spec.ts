import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { tick } from 'svelte';
import AppSelect from './AppSelect.svelte';

const items = [
	{ value: 'first_gym', label: '第一体育館' },
	{ value: 'second_gym', label: '第二体育館' }
];

function getSelect(result: Awaited<ReturnType<typeof render>>) {
	const select = result.container.querySelector('select');
	if (!select) throw new Error('select が見つかりません');
	return select;
}

describe('AppSelect.svelte', () => {
	it('shows the placeholder when value is empty', async () => {
		const result = await render(AppSelect, {
			name: 'venue',
			value: '',
			placeholder: '体育館を選択',
			items
		});

		const select = getSelect(result);
		expect(select.selectedOptions[0]?.textContent).toBe('体育館を選択');
		expect(select.value).toBe('');
	});

	it('shows the selected item label', async () => {
		const result = await render(AppSelect, { name: 'venue', value: 'second_gym', items });

		expect(getSelect(result).selectedOptions[0]?.textContent).toBe('第二体育館');
	});

	it('shows the placeholder but keeps the value when it is not in items', async () => {
		const result = await render(AppSelect, {
			name: 'venue',
			value: 'unknown',
			placeholder: '未設定',
			items
		});

		const select = getSelect(result);
		expect(select.selectedOptions[0]?.textContent).toBe('未設定');
		expect(select.value).toBe('unknown');
	});

	it('does not add a placeholder when an item already has the empty value', async () => {
		const result = await render(AppSelect, {
			name: 'player',
			value: '',
			placeholder: '未入力',
			items: [{ value: '', label: '未入力' }, ...items]
		});

		expect(getSelect(result).options).toHaveLength(3);
	});

	it('calls onValueChange when an item is chosen', async () => {
		const onValueChange = vi.fn();
		render(AppSelect, {
			name: 'venue',
			value: '',
			placeholder: '体育館を選択',
			items,
			onValueChange
		});

		await page.getByRole('combobox').selectOptions('第二体育館');

		expect(onValueChange).toHaveBeenCalledWith('second_gym');
	});

	it('keeps the selected value after the parent form is reset', async () => {
		const form = document.body.appendChild(document.createElement('form'));
		render(AppSelect, {
			target: form,
			props: { name: 'venue', value: 'second_gym', items }
		});

		form.reset();
		await tick();
		await new Promise((resolve) => setTimeout(resolve, 0));

		expect(new FormData(form).get('venue')).toBe('second_gym');
	});

	it('requires a choice when required and empty', async () => {
		const result = await render(AppSelect, { name: 'venue', value: '', items, required: true });

		expect(getSelect(result).checkValidity()).toBe(false);
	});

	it('disables the select when disabled=true', async () => {
		render(AppSelect, { name: 'venue', value: '', items, disabled: true });

		await expect.element(page.getByRole('combobox')).toBeDisabled();
	});

	it('puts custom classes on the outer box', async () => {
		const result = await render(AppSelect, { name: 'venue', value: '', items, class: 'max-w-xs' });

		expect(getSelect(result).parentElement).toHaveClass('max-w-xs');
	});

	it('names the select with aria-label', async () => {
		render(AppSelect, { value: '', items, 'aria-label': '体育館' });

		await expect.element(page.getByRole('combobox', { name: '体育館' })).toBeInTheDocument();
	});
});
