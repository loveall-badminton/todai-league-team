import * as v from 'valibot';
import {
	loadJsonFromLocalStorage,
	removeLocalStorageItem,
	saveJsonToLocalStorage
} from '#lib/utils/localStorage.ts';

/** 画面の明るさ。system は端末の設定(prefers-color-scheme)に従う */
export type ThemePreference = 'light' | 'dark' | 'system';

/** localStorage の名前。app.html の script も同じ名前で読む */
export const THEME_STORAGE_KEY = 'theme';

const explicitThemeSchema = v.picklist(['light', 'dark']);

/**
 * 利用者が選んだ明るさ。選んだ値は端末の localStorage に保存し、html の data-theme に写す。
 * 端末に合わせるときは data-theme を外し、CSS(layout.css の dark の variant)が端末の設定に従う。
 * 描画前の反映は app.html の script が受け持つので、ここは選び直したときだけ書き換える。
 */
class ThemeState {
	#preference = $state<ThemePreference>('system');

	get preference() {
		return this.#preference;
	}

	/** 保存してある値を読み込む。localStorage を使うので onMount から呼ぶ */
	load() {
		this.#preference = loadJsonFromLocalStorage(THEME_STORAGE_KEY, explicitThemeSchema) ?? 'system';
	}

	set(preference: ThemePreference) {
		this.#preference = preference;
		if (preference === 'system') removeLocalStorageItem(THEME_STORAGE_KEY);
		else saveJsonToLocalStorage(THEME_STORAGE_KEY, explicitThemeSchema, preference);
		applyThemePreference(document.documentElement, preference);
	}
}

/** ブラウザの上の帯の色(ヘッダーの面の色)。app.html の meta と同じ値 */
const THEME_COLORS = { light: '#ffffff', dark: '#18181b' } as const;

/**
 * html に選んだ明るさを写し、ブラウザの上の帯の色もそろえる。app.html の script と同じことをする。
 * 帯の meta はライト用とダーク用の 2 つで、端末に合わせるときはそれぞれ自分の色に戻す
 */
export function applyThemePreference(root: HTMLElement, preference: ThemePreference) {
	if (preference === 'system') delete root.dataset.theme;
	else root.dataset.theme = preference;

	for (const meta of root.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
		const own = meta.media.includes('dark') ? 'dark' : 'light';
		meta.content = THEME_COLORS[preference === 'system' ? own : preference];
	}
}

export const theme = new ThemeState();
