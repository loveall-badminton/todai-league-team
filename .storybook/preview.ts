import type { Preview } from '@storybook/sveltekit';
import '../src/routes/layout.css';

const preview: Preview = {
	parameters: {
		layout: 'padded',
		backgrounds: { options: { page: { name: 'page', value: '#fafafa' } } },
		controls: { expanded: true },
		// アクセシビリティの違反は、見本をテストとして流すときに失敗にする
		a11y: { test: 'error' }
	},
	initialGlobals: { backgrounds: { value: 'page' } },
	// 部品ごとに、props の表つきの説明ページを作る
	tags: ['autodocs']
};

export default preview;
