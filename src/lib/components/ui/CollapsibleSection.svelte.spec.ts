import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import CollapsibleSection from './CollapsibleSection.svelte';

function details(container: HTMLElement) {
	const element = container.querySelector('details');
	if (!element) throw new Error('details が見つかりません');
	return element;
}

describe('CollapsibleSection.svelte', () => {
	it('renders the title', async () => {
		render(CollapsibleSection, { props: { title: 'スコア訂正' } });
		await expect.element(page.getByText('スコア訂正')).toBeInTheDocument();
	});

	it('starts closed and hides the content', async () => {
		const result = await render(CollapsibleSection, { props: { title: '詳細' } });
		expect(details(result.container).open).toBe(false);
	});

	it('opens when the title is clicked, and closes after shrinking on the second click', async () => {
		const result = await render(CollapsibleSection, { props: { title: '詳細' } });
		const summary = page.getByText('詳細');
		const body = () => result.container.querySelector('details > div');

		await summary.click();
		expect(details(result.container).open).toBe(true);
		await expect.poll(() => body()?.classList.contains('grid-rows-[1fr]')).toBe(true);

		await summary.click();
		// 縮め終わるまでは中身を描いたまま
		expect(body()).toHaveClass('grid-rows-[0fr]');
		await expect.poll(() => details(result.container).open).toBe(false);
	});

	it('follows the browser when it opens the details itself', async () => {
		const result = await render(CollapsibleSection, { props: { title: '詳細' } });
		const element = details(result.container);

		element.open = true;
		await expect
			.poll(() =>
				result.container.querySelector('details > div')?.classList.contains('grid-rows-[1fr]')
			)
			.toBe(true);
	});

	it('puts the class on the title row', async () => {
		const result = await render(CollapsibleSection, {
			props: { title: '詳細', class: 'rounded-element bg-zinc-100 p-4' }
		});
		expect(result.container.querySelector('summary')).toHaveClass('rounded-element');
	});
});
