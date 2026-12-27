import type { ClientInit, HandleClientError } from '@sveltejs/kit/hooks';
import { version } from '$app/env';
import { createClientErrorReporter, sendClientErrorReport } from '#lib/clientErrors.ts';

// 画面で起きたエラーをサーバーのログに残す(src/lib/clientErrors.ts)
const report = createClientErrorReporter(sendClientErrorReport);

function currentPath() {
	return location.pathname;
}

export const init: ClientInit = () => {
	// SvelteKit の handleError に来ない、ボタンの処理などで起きたエラー
	window.addEventListener('error', (event) => {
		report({ kind: 'error', error: event.error ?? event.message, path: currentPath(), version });
	});
	window.addEventListener('unhandledrejection', (event) => {
		report({ kind: 'unhandledrejection', error: event.reason, path: currentPath(), version });
	});
};

export const handleError: HandleClientError = ({ kind, error }) => {
	// error() で意図して出したもの(app)と、404 などの SvelteKit が出したもの(framework)は残さない
	if (kind !== 'unknown') return;
	report({ kind: 'handleError', error, path: currentPath(), version });
};
