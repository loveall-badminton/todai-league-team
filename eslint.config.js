import prettier from 'eslint-config-prettier';
import path from 'node:path';
import { includeIgnoreFile } from '@eslint/config-helpers';
import js from '@eslint/js';
import svelte from 'eslint-plugin-svelte';
import { defineConfig } from 'eslint/config';
import globals from 'globals';
import ts from 'typescript-eslint';
import { loadConfig } from '@sveltejs/load-config';

const svelteConfig = (await loadConfig('./', { traverse: false }))?.config;

const gitignorePath = path.resolve(import.meta.dirname, '.gitignore');

export default defineConfig(
	includeIgnoreFile(gitignorePath),
	js.configs.recommended,
	ts.configs.recommended,
	svelte.configs.recommended,
	prettier,
	svelte.configs.prettier,
	{
		languageOptions: { globals: { ...globals.browser, ...globals.node } },
		rules: {
			// typescript-eslint strongly recommend that you do not use the no-undef lint rule on TypeScript projects.
			// see: https://typescript-eslint.io/troubleshooting/faqs/eslint/#i-get-errors-from-the-no-undef-rule-about-global-variables-not-being-defined-even-though-there-are-no-typescript-errors
			'no-undef': 'off'
		}
	},
	{
		files: ['**/*.svelte', '**/*.svelte.ts', '**/*.svelte.js'],
		languageOptions: {
			parserOptions: {
				projectService: true,
				extraFileExtensions: ['.svelte'],
				parser: ts.parser,
				svelteConfig
			}
		}
	},
	{
		// e2e では決まった時間だけ待たない。結果(トースト、URL、要素、件数)を待つ(AGENTS.md の Testing)
		files: ['e2e/**/*.ts'],
		rules: {
			'no-restricted-properties': [
				'error',
				{
					property: 'waitForTimeout',
					message:
						'決まった時間だけ待たず、結果(トースト・URL・要素の表示や件数)を expect で待ってください。'
				}
			]
		}
	},
	{
		// spec は hydration を待つ page を持つ e2e/support/fixtures の test を使う
		files: ['e2e/**/*.spec.ts'],
		rules: {
			'no-restricted-imports': [
				'error',
				{
					paths: [
						{
							name: '@playwright/test',
							message:
								'e2e/support/fixtures から import してください(page.goto が hydration を待つ)。'
						}
					]
				}
			]
		}
	},
	{
		// ライブ画面への通知は liveChanges.ts の関数で送る(何が変わったか→どのトピック・範囲かをそこで決める)
		files: ['src/**/*.ts', 'src/**/*.svelte'],
		ignores: ['src/lib/server/realtime/liveChanges.ts', 'src/lib/server/realtime/*.test.ts'],
		rules: {
			'no-restricted-imports': [
				'error',
				{
					patterns: [
						{
							group: ['**/realtime/broadcast', '**/realtime/broadcast.ts'],
							message:
								'#lib/server/realtime/liveChanges.ts の関数で通知してください(トピックと範囲はそこで決める)。'
						}
					]
				}
			]
		}
	},
	{
		// Promise は await・return するか、void で捨てると明示するか、waitUntil に渡す。投げっぱなしだと
		// 失敗に気づけない(Cloudflare の Workers Best Practices)。型の情報が要るので projectService で読む
		files: ['src/**/*.ts', 'src/**/*.svelte', 'workers/*/src/**/*.ts'],
		ignores: ['**/*.test.ts', '**/*.spec.ts', '**/*.stories.svelte', 'src/stories/**'],
		languageOptions: { parserOptions: { projectService: true } },
		rules: { '@typescript-eslint/no-floating-promises': 'error' }
	},
	{
		// Override or add rule settings here, such as:
		// 'svelte/button-has-type': 'error'
		rules: {}
	}
);
