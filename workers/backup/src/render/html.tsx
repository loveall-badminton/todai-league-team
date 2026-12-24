import { EmergencyPage } from './page/EmergencyPage';
import type { EmergencyView } from './view';

/** 緊急運営継続パケット(emergency.html)を作る */
export function renderEmergencyHtml(view: EmergencyView): string {
	const html = (<EmergencyPage view={view} />).toString();
	// 部品はどれも同期なので文字列になる。Promise なら非同期の部品が紛れ込んでいる
	if (typeof html !== 'string') throw new Error('emergency page must render synchronously');
	return `<!doctype html>\n${html}`;
}
