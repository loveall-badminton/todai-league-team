/**
 * シードのスクリプト(scripts/seed*.ts)から D1 を読み書きする。
 *
 * - マイグレーションとデータベースの検索は cf を使う
 * - SQL は wrangler の d1 execute で流す。シードの SQL は数 MB あり、cf の d1 query
 *   (SQL を引数で渡す)では扱えないため。wrangler は D1 を設定ファイルから引くので、cf と同じ
 *   ID を書いた一時的な設定を渡す(wrangler は cf dev が使うので依存にある)
 *
 * 手元の D1 は scripts/local.mjs(vite と cf dev)と同じ .cloudflare/state にある。
 */
import { execFileSync, type ExecFileSyncOptions } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { cliEnv, findDatabaseId, parseCfJson } from './deploy.mjs';

// cloudflare.environments.ts の LOCAL_D1_ID と COMPATIBILITY_DATE
const LOCAL_D1_ID = '00000000-0000-4000-8000-00000000d1d1';
const COMPATIBILITY_DATE = '2026-12-31';
const ROOT = resolve(import.meta.dirname, '..');
const CF_BIN = join(ROOT, 'node_modules/.bin/cf');
// 手元からの実行なので、.env の CLOUDFLARE_ACCOUNT_ID を使う。CI はプロンプトを出さないため
const ENV = { ...cliEnv(), CI: 'true' };

export const DEFAULT_LOCAL_STATE = join(ROOT, '.cloudflare/state');

export interface D1Target {
	/** リモートの D1 の名前 */
	databaseName: string;
	/** 手元の D1 を使うときの置き場所。なければリモート */
	localState?: string;
}

export interface D1 {
	/** SQL(複数の文も可)を 1 回で流す。先頭の PRAGMA defer_foreign_keys が全体に効く */
	execute(sql: string, opts?: ExecFileSyncOptions): void;
	/** SQL ファイルを 1 回で流す */
	executeFile(file: string, opts?: ExecFileSyncOptions): void;
	/** drizzle/ のマイグレーションのうち、まだのものを当てる */
	migrate(opts?: ExecFileSyncOptions): void;
	readonly label: string;
}

function cf(args: string[], opts?: ExecFileSyncOptions): string {
	return execFileSync(CF_BIN, args, {
		cwd: ROOT,
		env: ENV,
		encoding: 'utf-8',
		maxBuffer: 64 * 1024 * 1024,
		stdio: ['ignore', 'pipe', 'inherit'],
		timeout: 180_000,
		...opts
	}) as string;
}

function resolveRemoteId(databaseName: string): string {
	const output = cf(['d1', 'list', '--name', databaseName]);
	const id = findDatabaseId(parseCfJson({ stdout: output, stderr: '' }), databaseName);
	if (!id) throw new Error(`D1 database "${databaseName}" was not found`);
	return id;
}

export function openD1(target: D1Target): D1 {
	let id: string | undefined;
	const databaseId = () =>
		(id ??= target.localState ? LOCAL_D1_ID : resolveRemoteId(target.databaseName));
	const local = () =>
		target.localState ? ['--local', '--persist-to', resolve(target.localState)] : [];
	// wrangler d1 execute はリモートに --remote が要る。cf はリモートが既定で、--remote を受け付けない
	const wranglerLocation = () => (target.localState ? local() : ['--remote']);

	function wranglerExecute(input: string[], opts?: ExecFileSyncOptions) {
		const dir = mkdtempSync(join(tmpdir(), 'todai-league-d1-'));
		try {
			const config = join(dir, 'wrangler.json');
			writeFileSync(
				config,
				JSON.stringify({
					name: 'todai-league-seed',
					compatibility_date: COMPATIBILITY_DATE,
					d1_databases: [
						{ binding: 'DB', database_name: target.databaseName, database_id: databaseId() }
					]
				})
			);
			execFileSync(
				'pnpm',
				[
					'exec',
					'wrangler',
					'd1',
					'execute',
					'DB',
					'-c',
					config,
					'--yes',
					...wranglerLocation(),
					...input
				],
				{ cwd: ROOT, env: ENV, stdio: 'pipe', timeout: 600_000, ...opts }
			);
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	}

	return {
		label: target.localState ? `local D1 (${target.localState})` : `D1 ${target.databaseName}`,
		execute(sql, opts) {
			const dir = mkdtempSync(join(tmpdir(), 'todai-league-sql-'));
			try {
				const file = join(dir, 'input.sql');
				writeFileSync(file, sql, 'utf-8');
				wranglerExecute(['--file', file], opts);
			} finally {
				rmSync(dir, { recursive: true, force: true });
			}
		},
		executeFile(file, opts) {
			wranglerExecute(['--file', resolve(file)], opts);
		},
		migrate(opts) {
			const args = ['d1', 'migrations', 'apply', databaseId(), ...local(), '--dir', 'drizzle'];
			// 手元の D1 は development の設定(cloudflare.environments.ts)で LOCAL_D1_ID を指す
			if (target.localState) args.push('--mode', 'development');
			cf(args, { stdio: 'inherit', ...opts });
		}
	};
}
