import { beforeEach, describe, expect, test, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import {
	COMPATIBILITY_DATE,
	LOCAL_D1_ID,
	cloudflareEnvironment
} from '../cloudflare.environments.ts';
import {
	AUTH_SECRET,
	CI_WORKER_OVERRIDES,
	TARGETS,
	appWorkerName,
	findDatabaseId,
	parseArgs,
	parseCfJson,
	runDeploy
} from './deploy.mjs';

type CfResult = { ok: boolean; code: number; stdout: string; stderr: string };
type CfCall = { args: string[]; options?: { cwd?: string; env?: object; unset?: string[] } };

const ok = (stdout: unknown = ''): CfResult => ({
	ok: true,
	code: 0,
	stdout: typeof stdout === 'string' ? stdout : JSON.stringify(stdout),
	stderr: ''
});
const failed = (stdout: unknown = ''): CfResult => ({
	ok: false,
	code: 1,
	stdout: typeof stdout === 'string' ? stdout : JSON.stringify(stdout),
	stderr: ''
});

const MISSING_WORKER = {
	error: {
		kind: 'api',
		status: 404,
		errors: [{ code: 10007, message: 'This Worker does not exist on your account.' }]
	}
};

/**
 * cf の呼び出しを記録する偽物。引数の先頭 2 語(d1 list など)で返す結果を決める
 */
function buildDeps(responses: Record<string, CfResult> = {}) {
	const calls: CfCall[] = [];
	const defaults: Record<string, CfResult> = {
		'd1 list': ok([{ name: 'todai-league', uuid: 'existing-prod-id' }]),
		'd1 create': ok({ uuid: 'new-id', name: 'todai-league' }),
		'd1 migrations': ok('migrated'),
		deploy: ok('deployed'),
		'workers secrets': ok([{ name: AUTH_SECRET, type: 'secret_text' }])
	};
	const cf = vi.fn(async (args: string[], options?: CfCall['options']) => {
		calls.push({ args, options });
		const two = args.slice(0, 2).join(' ');
		return responses[two] ?? defaults[two] ?? responses[args[0]] ?? defaults[args[0]] ?? ok();
	});
	const secretFiles: Record<string, string>[] = [];
	const deps = {
		cf,
		runPreflight: vi.fn(async () => {}),
		runBuild: vi.fn(async () => {}),
		generateAuthSecret: vi.fn(() => 'generated-secret'),
		withSecretsFile: vi.fn(
			async (secrets: Record<string, string>, fn: (file: string) => Promise<void>) => {
				secretFiles.push(secrets);
				return fn('/tmp/secrets.json');
			}
		)
	};
	return { deps, calls, secretFiles };
}

const commands = (calls: CfCall[]) => calls.map((call) => call.args.join(' '));

beforeEach(() => {
	vi.spyOn(console, 'log').mockImplementation(() => {});
	vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('TARGETS', () => {
	test.each([
		['prod', 'production'],
		['staging', 'staging']
	] as const)('%s matches cloudflare.environments.ts', (target, mode) => {
		const environment = cloudflareEnvironment(mode);
		expect(TARGETS[target]).toEqual({
			mode,
			appWorker: environment.appWorker,
			realtimeWorker: environment.realtimeWorker,
			databaseName: environment.d1.name
		});
	});
});

// 書き写した値がずれていないか(シードの d1.ts と backup Worker の設定は cloudflare.environments.ts を読まない)
describe('values copied from cloudflare.environments.ts', () => {
	test('match the originals', () => {
		const seed = readFileSync('scripts/d1.ts', 'utf8');
		expect(seed).toContain(`const LOCAL_D1_ID = '${LOCAL_D1_ID}';`);
		expect(seed).toContain(`const COMPATIBILITY_DATE = '${COMPATIBILITY_DATE}';`);
		expect(readFileSync('workers/backup/cloudflare.config.ts', 'utf8')).toContain(
			`compatibilityDate: '${COMPATIBILITY_DATE}'`
		);
	});
});

describe('parseArgs', () => {
	test('defaults to the production CLI flow', () => {
		expect(parseArgs([])).toEqual({ target: 'prod', flow: 'cli' });
	});

	test('reads --target in both forms', () => {
		expect(parseArgs(['--target', 'staging'])).toEqual({ target: 'staging', flow: 'cli' });
		expect(parseArgs(['--target=staging'])).toEqual({ target: 'staging', flow: 'cli' });
	});

	test('reads the Workers Builds and button flows', () => {
		expect(parseArgs(['--workers-builds'])).toEqual({ target: 'prod', flow: 'workers-builds' });
		expect(parseArgs(['--button'])).toEqual({ target: 'prod', flow: 'button' });
	});

	test('rejects unknown targets, unknown arguments and staging in CI flows', () => {
		expect(() => parseArgs(['--target', 'dev'])).toThrow('Unknown target');
		expect(() => parseArgs(['--target', 'toString'])).toThrow('Unknown target');
		expect(() => parseArgs(['--target'])).toThrow('Missing value');
		expect(() => parseArgs(['--force'])).toThrow('Unknown argument');
		expect(() => parseArgs(['--button', '--target', 'staging'])).toThrow('production config');
	});

	test('reads --migrate-only with a target', () => {
		expect(parseArgs(['--migrate-only', '--target', 'staging'])).toEqual({
			target: 'staging',
			flow: 'migrate'
		});
	});

	test('returns help', () => {
		expect(parseArgs(['--help'])).toEqual({ help: true });
	});
});

describe('parseCfJson', () => {
	test('reads JSON from stdout, skipping leading noise', () => {
		expect(parseCfJson({ stdout: 'npm warn something\n[{"name":"a"}]', stderr: '' })).toEqual([
			{ name: 'a' }
		]);
	});

	test('falls back to stderr', () => {
		expect(parseCfJson({ stdout: '', stderr: '{"error":{"status":404}}' })).toEqual({
			error: { status: 404 }
		});
	});

	test('returns undefined when nothing parses', () => {
		expect(parseCfJson({ stdout: 'plain text', stderr: '' })).toBeUndefined();
	});
});

describe('findDatabaseId', () => {
	test('matches the exact name only', () => {
		const list = [
			{ name: 'todai-league-staging', uuid: 'staging' },
			{ name: 'todai-league', uuid: 'prod' }
		];
		expect(findDatabaseId(list, 'todai-league')).toBe('prod');
		expect(findDatabaseId({ result: list }, 'todai-league-staging')).toBe('staging');
		expect(findDatabaseId(list, 'other')).toBeUndefined();
		expect(findDatabaseId(undefined, 'todai-league')).toBeUndefined();
	});
});

describe('appWorkerName', () => {
	test('uses the connected Worker in Workers Builds', () => {
		const env = { WRANGLER_CI_OVERRIDE_NAME: 'my-league' };
		expect(appWorkerName('prod', 'button', env)).toBe('my-league');
		expect(appWorkerName('prod', 'workers-builds', env)).toBe('my-league');
	});

	test('ignores the override on a developer machine', () => {
		expect(appWorkerName('prod', 'cli', { WRANGLER_CI_OVERRIDE_NAME: 'x' })).toBe('todai-league');
		expect(appWorkerName('staging', 'cli', {})).toBe('todai-league-staging');
	});
});

describe('runDeploy', () => {
	test('CLI: builds, migrates, then deploys realtime before the app', async () => {
		const { deps, calls } = buildDeps();
		await runDeploy({ target: 'prod', flow: 'cli' }, deps, {});

		expect(deps.runPreflight).toHaveBeenCalledWith('prod');
		expect(deps.runBuild).toHaveBeenCalledWith('production');
		expect(commands(calls)).toEqual([
			'd1 list --name todai-league',
			'd1 migrations apply existing-prod-id --dir drizzle',
			'deploy --mode production',
			'workers secrets list --worker todai-league',
			'deploy --prebuilt'
		]);
		expect(calls[1].options?.env).toEqual({ CI: 'true' });
	});

	test('realtime deploy runs in its own directory without the Workers Builds name override', async () => {
		const { deps, calls } = buildDeps();
		await runDeploy({ target: 'staging', flow: 'cli' }, deps, {});

		const realtime = calls.find((call) => call.args.join(' ') === 'deploy --mode staging');
		expect(realtime?.options?.cwd).toMatch(/workers\/realtime$/);
		expect(realtime?.options?.unset).toEqual(CI_WORKER_OVERRIDES);
		expect(CI_WORKER_OVERRIDES).toContain('WRANGLER_CI_OVERRIDE_NAME');
	});

	test('creates a missing database when provisioning is allowed', async () => {
		const { deps, calls } = buildDeps({ 'd1 list': ok([]) });
		await runDeploy({ target: 'prod', flow: 'button' }, deps, {});

		expect(commands(calls).slice(0, 3)).toEqual([
			'd1 list --name todai-league',
			'd1 create --name todai-league',
			'd1 migrations apply new-id --dir drizzle'
		]);
		expect(deps.runBuild).not.toHaveBeenCalled();
		expect(deps.runPreflight).not.toHaveBeenCalled();
	});

	test('Workers Builds never creates a database', async () => {
		const { deps, calls } = buildDeps({ 'd1 list': ok([]) });
		await expect(runDeploy({ target: 'prod', flow: 'workers-builds' }, deps, {})).rejects.toThrow(
			'was not found'
		);
		expect(commands(calls)).toEqual(['d1 list --name todai-league']);
	});

	test('creates BETTER_AUTH_SECRET together with the first app deploy', async () => {
		const { deps, calls, secretFiles } = buildDeps({ 'workers secrets': failed(MISSING_WORKER) });
		await runDeploy({ target: 'prod', flow: 'button' }, deps, {
			WRANGLER_CI_OVERRIDE_NAME: 'my-league'
		});

		expect(commands(calls).slice(-2)).toEqual([
			'workers secrets list --worker my-league',
			'deploy --prebuilt --secrets-file /tmp/secrets.json'
		]);
		expect(secretFiles).toEqual([{ [AUTH_SECRET]: 'generated-secret' }]);
	});

	test('keeps an existing BETTER_AUTH_SECRET', async () => {
		const { deps, secretFiles } = buildDeps();
		await runDeploy({ target: 'prod', flow: 'button' }, deps, {});
		expect(secretFiles).toEqual([]);
		expect(deps.generateAuthSecret).not.toHaveBeenCalled();
	});

	test('Workers Builds stops before the app deploy when the secret is missing', async () => {
		const { deps, calls } = buildDeps({ 'workers secrets': ok([]) });
		await expect(runDeploy({ target: 'prod', flow: 'workers-builds' }, deps, {})).rejects.toThrow(
			`${AUTH_SECRET} is not set`
		);
		expect(commands(calls)).not.toContain('deploy --prebuilt');
	});

	test('stops when listing secrets fails for another reason', async () => {
		const { deps } = buildDeps({ 'workers secrets': failed({ error: { status: 403 } }) });
		await expect(runDeploy({ target: 'prod', flow: 'cli' }, deps, {})).rejects.toThrow(
			'Failed to list the secrets'
		);
	});

	test.each([
		['d1 list', 'Failed to list D1 databases'],
		['d1 migrations', 'D1 migration failed']
	])('stops when %s fails', async (command, message) => {
		const { deps, calls } = buildDeps({ [command]: failed('boom') });
		await expect(runDeploy({ target: 'prod', flow: 'cli' }, deps, {})).rejects.toThrow(message);
		expect(commands(calls)).not.toContain('deploy --prebuilt');
	});

	test('stops when the realtime deploy fails, before the app deploy', async () => {
		const { deps, calls } = buildDeps();
		deps.cf.mockImplementation(async (args: string[], options?: CfCall['options']) => {
			calls.push({ args, options });
			if (args[0] === 'deploy') return failed('realtime boom');
			if (args[0] === 'd1' && args[1] === 'list') {
				return ok([{ name: 'todai-league', uuid: 'id' }]);
			}
			return ok();
		});
		await expect(runDeploy({ target: 'prod', flow: 'cli' }, deps, {})).rejects.toThrow(
			'Realtime Worker deploy failed'
		);
		expect(commands(calls)).not.toContain('deploy --prebuilt');
	});

	test('--migrate-only stops after the migrations and never creates a database', async () => {
		const { deps, calls } = buildDeps({
			'd1 list': ok([{ name: 'todai-league-staging', uuid: 'staging-id' }])
		});
		await runDeploy({ target: 'staging', flow: 'migrate' }, deps, {});
		expect(commands(calls)).toEqual([
			'd1 list --name todai-league-staging',
			'd1 migrations apply staging-id --dir drizzle'
		]);
		expect(deps.runBuild).not.toHaveBeenCalled();
	});

	test('reports a database it could not read the ID of', async () => {
		const { deps } = buildDeps({ 'd1 list': ok([]), 'd1 create': ok({}) });
		await expect(runDeploy({ target: 'prod', flow: 'cli' }, deps, {})).rejects.toThrow(
			'Could not read the ID'
		);
	});
});
