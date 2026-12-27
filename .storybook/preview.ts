import type { Preview } from '@storybook/sveltekit';
import '../src/routes/layout.css';
import WithToaster from '../src/stories/WithToaster.svelte';

// 画面幅。審判・チーム・ライブはスマホ、運営の画面は PC で使う
const viewports = {
	iphoneSe: {
		name: 'iPhone SE (375)',
		styles: { width: '375px', height: '667px' },
		type: 'mobile'
	},
	iphone: {
		name: 'iPhone (393)',
		styles: { width: '393px', height: '852px' },
		type: 'mobile'
	},
	pc: {
		name: 'PC (1280)',
		styles: { width: '1280px', height: '800px' },
		type: 'desktop'
	}
} as const;

const preview: Preview = {
	parameters: {
		layout: 'padded',
		controls: { expanded: true },
		viewport: { options: viewports },
		// アクセシビリティの違反は、見本をテストとして流すときに失敗にする
		a11y: { test: 'error' }
	},
	// ページの地の色は layout.css の body が決める(ダークでは暗くなる)。
	// 画面の明るさ。ツールバーで切り替える。見本ごとに globals: { theme: 'dark' } でも決められる
	globalTypes: {
		theme: {
			description: '画面の明るさ',
			toolbar: {
				title: '明るさ',
				icon: 'mirror',
				items: [
					{ value: 'light', title: 'ライト' },
					{ value: 'dark', title: 'ダーク' }
				],
				dynamicTitle: true
			}
		}
	},
	initialGlobals: { theme: 'light' },
	// トースト(svelte-sonner)を出す部品の見本でも、トーストが見えるようにする。
	// 選んだ明るさも html に写す
	decorators: [
		(_story, context) => ({
			Component: WithToaster,
			props: { theme: context.globals.theme === 'dark' ? 'dark' : 'light' }
		})
	],
	// 部品ごとに、props の表つきの説明ページを作る
	tags: ['autodocs']
};

export default preview;
