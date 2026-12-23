import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseEnv } from 'node:util';

const HELP = `Usage:
  node scripts/deploy.mjs [--target prod|staging]   Build and deploy from a developer machine
  node scripts/deploy.mjs --workers-builds          Deploy command for Cloudflare Workers Builds
  node scripts/deploy.mjs --button                  Deploy command for the Deploy to Cloudflare button
  node scripts/deploy.mjs --migrate-only [--target prod|staging]
                                                    Apply D1 migrations only (developer machine)

Steps (cf CLI; configs are cloudflare.config.ts and workers/realtime/cloudflare.config.ts):

  [preflight -> build]           only from a developer machine
  find the D1 database by name   create it when missing (developer machine, button)
  apply D1 migrations
  deploy the realtime Worker     the app binds to its Durable Objects, so it goes first
  deploy the app Worker          creates BETTER_AUTH_SECRET when missing
                                 (developer machine, button)

--workers-builds deploys an environment that already exists: the D1 database and
BETTER_AUTH_SECRET must be there. It never creates resources or secrets.

Workers Builds runs the build command (pnpm build) before the deploy command.`;

/**
 * 環境ごとの名前。cloudflare.environments.ts と同じ値にする(scripts/deploy.logic.test.ts が確かめる)。
 * Node がそのまま読めるよう、TypeScript のファイルは import しない。
 */
export const TARGETS = {
	prod: {
		mode: 'production',
		appWorker: 'todai-league',
		realtimeWorker: 'todai-league-realtime',
		databaseName: 'todai-league'
	},
	staging: {
		mode: 'staging',
		appWorker: 'todai-league-staging',
		realtimeWorker: 'todai-league-realtime-staging',
		databaseName: 'todai-league-staging'
	}
};

export const AUTH_SECRET = 'BETTER_AUTH_SECRET';

const ROOT = path.resolve(import.meta.dirname, '..');
const REALTIME_DIR = path.join(ROOT, 'workers/realtime');
const CF_BIN = path.join(ROOT, 'node_modules/.bin/cf');

/**
 * Workers Builds がつないだ Worker を指すための変数。アプリのデプロイでは cf がこれで名前を
 * 置き換える。リアルタイム用 Worker のデプロイに残すと、そちらまで同じ名前に置き換わる。
 */
export const CI_WORKER_OVERRIDES = ['WRANGLER_CI_OVERRIDE_NAME', 'WRANGLER_CI_MATCH_TAG'];

/**
 * Spawn a command with argument-array only and capture output.
 * Always resolves; callers inspect ".ok".
 */
function run(command, args, options = {}) {
	return new Promise((resolve) => {
		const child = spawn(command, args, {
			cwd: options.cwd ?? ROOT,
			stdio: ['ignore', 'pipe', 'pipe'],
			env: options.env ?? process.env
		});

		let stdout = '';
		let stderr = '';

		child.stdout.on('data', (chunk) => {
			stdout += chunk;
		});
		child.stderr.on('data', (chunk) => {
			stderr += chunk;
		});

		child.on('error', (error) => {
			resolve({ ok: false, code: -1, stdout, stderr, error });
		});
		child.on('close', (code) => {
			resolve({ ok: code === 0, code: code ?? -1, stdout, stderr });
		});
	});
}

export function parseArgs(argv) {
	let target = 'prod';
	let flow = 'cli';

	for (let i = 0; i < argv.length; i += 1) {
		const arg = argv[i];
		if (arg === '--help' || arg === '-h') return { help: true };
		if (arg === '--workers-builds') {
			flow = 'workers-builds';
			continue;
		}
		if (arg === '--button') {
			flow = 'button';
			continue;
		}
		if (arg === '--migrate-only') {
			flow = 'migrate';
			continue;
		}
		if (arg === '--target' || arg.startsWith('--target=')) {
			const value = arg === '--target' ? argv[(i += 1)] : arg.slice('--target='.length);
			if (!value || value.startsWith('-')) throw new Error('Missing value for --target');
			target = value;
			continue;
		}
		throw new Error(`Unknown argument: ${arg}`);
	}

	if (!Object.hasOwn(TARGETS, target)) throw new Error(`Unknown target: ${target}`);
	if ((flow === 'workers-builds' || flow === 'button') && target !== 'prod') {
		throw new Error(`--${flow} deploys the production config only; drop --target`);
	}
	return { target, flow };
}

/** 流れごとの違い */
export function flowOptions(flow) {
	return {
		cli: { preflight: true, build: true, provision: true },
		'workers-builds': { preflight: false, build: false, provision: false },
		button: { preflight: false, build: false, provision: true },
		migrate: { preflight: false, build: false, provision: false, migrateOnly: true }
	}[flow];
}

/** cf の JSON 出力を読む。エラーも JSON で stdout か stderr に出る */
export function parseCfJson(result) {
	for (const text of [result.stdout, result.stderr]) {
		const trimmed = text?.trim();
		if (!trimmed) continue;
		const start = trimmed.search(/[[{]/);
		if (start === -1) continue;
		try {
			return JSON.parse(trimmed.slice(start));
		} catch {
			// 次を試す
		}
	}
	return undefined;
}

function logOutput(result) {
	if (result.stdout) console.log(result.stdout.trim());
	if (result.stderr) console.log(result.stderr.trim());
}

function fail(result, message) {
	logOutput(result);
	throw new Error(message);
}

/** `cf d1 list --name <name>` の出力から、名前が一致する D1 の ID を返す */
export function findDatabaseId(listOutput, databaseName) {
	const databases = Array.isArray(listOutput) ? listOutput : listOutput?.result;
	if (!Array.isArray(databases)) return undefined;
	return databases.find((db) => db?.name === databaseName)?.uuid;
}

export async function ensureDatabase(deps, databaseName, { provision }) {
	console.log(`Looking up D1 database "${databaseName}"...`);
	const list = await deps.cf(['d1', 'list', '--name', databaseName]);
	if (!list.ok) fail(list, 'Failed to list D1 databases');
	const existingId = findDatabaseId(parseCfJson(list), databaseName);
	if (existingId) return existingId;

	if (!provision) {
		throw new Error(
			`D1 database "${databaseName}" was not found. This deploy command only updates an ` +
				'environment that already exists. Run the first deploy with "pnpm run deploy" ' +
				'(developer machine) or "pnpm run deploy:button" (Deploy to Cloudflare button).'
		);
	}

	console.log(`Creating D1 database "${databaseName}"...`);
	const created = await deps.cf(['d1', 'create', '--name', databaseName]);
	if (!created.ok) fail(created, `Failed to create D1 database "${databaseName}"`);
	const output = parseCfJson(created);
	const id = output?.uuid ?? output?.result?.uuid;
	if (!id) fail(created, `Could not read the ID of the new D1 database "${databaseName}"`);
	return id;
}

export async function applyMigrations(deps, databaseId) {
	console.log('Applying D1 migrations...');
	const result = await deps.cf(
		// cf はリモートの D1 が既定(--remote という引数はない)
		['d1', 'migrations', 'apply', databaseId, '--dir', 'drizzle'],
		// 確認のプロンプトを出さない
		{ env: { CI: 'true' } }
	);
	if (!result.ok) fail(result, 'D1 migration failed');
	logOutput(result);
}

export async function deployRealtimeWorker(deps, mode) {
	console.log('Deploying the realtime Worker (Durable Objects)...');
	const result = await deps.cf(['deploy', '--mode', mode], {
		cwd: REALTIME_DIR,
		unset: CI_WORKER_OVERRIDES
	});
	if (!result.ok) fail(result, 'Realtime Worker deploy failed');
	logOutput(result);
}

/** アプリの Worker のシークレット名。Worker がまだなければ空 */
export async function listAppSecretNames(deps, workerName) {
	const result = await deps.cf(['workers', 'secrets', 'list', '--worker', workerName]);
	const output = parseCfJson(result);
	if (!result.ok) {
		const missingWorker =
			output?.error?.status === 404 ||
			(Array.isArray(output?.error?.errors) &&
				output.error.errors.some((error) => error?.code === 10007));
		if (missingWorker) return new Set();
		fail(result, `Failed to list the secrets of Worker "${workerName}"`);
	}
	const secrets = Array.isArray(output) ? output : output?.result;
	return new Set((secrets ?? []).map((secret) => secret?.name).filter(Boolean));
}

export function generateAuthSecret() {
	return randomBytes(32).toString('base64url');
}

export async function deployAppWorker(deps, { createAuthSecret }) {
	if (!createAuthSecret) {
		console.log('Deploying the app Worker...');
		const result = await deps.cf(['deploy', '--prebuilt']);
		if (!result.ok) fail(result, 'Worker deploy failed');
		logOutput(result);
		return;
	}

	// 値は表示もコミットもしない。デプロイと同時に入れるので、シークレットのない版は出ない
	console.log(`Deploying the app Worker with a new ${AUTH_SECRET}...`);
	await deps.withSecretsFile({ [AUTH_SECRET]: deps.generateAuthSecret() }, async (file) => {
		const result = await deps.cf(['deploy', '--prebuilt', '--secrets-file', file]);
		if (!result.ok) fail(result, 'Worker deploy failed');
		logOutput(result);
	});
	console.warn(
		`[BOOTSTRAP] Created ${AUTH_SECRET}. Do not rotate it unless you mean to sign everyone out.`
	);
}

async function withSecretsFile(secrets, fn) {
	const dir = await mkdtemp(path.join(tmpdir(), 'todai-league-secrets-'));
	const file = path.join(dir, 'secrets.json');
	try {
		await writeFile(file, JSON.stringify(secrets), { mode: 0o600 });
		return await fn(file);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
}

/**
 * cf は .env を読まない。手元からのデプロイでは、drizzle-kit 用に .env に書いてある
 * CLOUDFLARE_ACCOUNT_ID を使う(アカウントが複数あると cf が選べないため)。
 */
export function cliEnv() {
	const env = { ...process.env };
	const dotEnv = path.join(ROOT, '.env');
	if (!env.CLOUDFLARE_ACCOUNT_ID && existsSync(dotEnv)) {
		const accountId = parseEnv(readFileSync(dotEnv, 'utf8')).CLOUDFLARE_ACCOUNT_ID;
		if (accountId) env.CLOUDFLARE_ACCOUNT_ID = accountId;
	}
	return env;
}

function defaultDeps(baseEnv) {
	return {
		cf: (args, options = {}) => {
			const env = { ...baseEnv, ...options.env };
			for (const name of options.unset ?? []) delete env[name];
			return run(CF_BIN, args, { cwd: options.cwd, env });
		},
		runPreflight: async (target) => {
			console.log('Running preflight checks...');
			const result = await run('node', ['scripts/doctor.mjs', '--target', target], {
				env: baseEnv
			});
			if (!result.ok) fail(result, 'Preflight checks failed');
			logOutput(result);
		},
		runBuild: async (mode) => {
			console.log(`Building (mode ${mode})...`);
			const result = await run('pnpm', ['exec', 'vite', 'build', '--mode', mode], {
				env: baseEnv
			});
			if (!result.ok) fail(result, 'Build failed');
		},
		withSecretsFile,
		generateAuthSecret
	};
}

/**
 * Workers Builds は、つないだ Worker の名前を WRANGLER_CI_OVERRIDE_NAME で渡す
 * (Deploy Button では利用者が名前を決める)。アプリの Worker はその名前でデプロイされる。
 */
export function appWorkerName(target, flow, env = process.env) {
	const ci = flow === 'workers-builds' || flow === 'button';
	return (ci && env.WRANGLER_CI_OVERRIDE_NAME) || TARGETS[target].appWorker;
}

export async function runDeploy({ target, flow }, deps, env = process.env) {
	const options = flowOptions(flow);
	const { mode, databaseName } = TARGETS[target];
	console.log(`Deploying ${target} (${flow})`);

	if (options.preflight) await deps.runPreflight(target);
	if (options.build) await deps.runBuild(mode);

	const databaseId = await ensureDatabase(deps, databaseName, options);
	await applyMigrations(deps, databaseId);
	if (options.migrateOnly) {
		console.log(`Migrations applied to ${target}.`);
		return;
	}
	await deployRealtimeWorker(deps, mode);

	const workerName = appWorkerName(target, flow, env);
	const secrets = await listAppSecretNames(deps, workerName);
	const createAuthSecret = !secrets.has(AUTH_SECRET);
	if (createAuthSecret && !options.provision) {
		throw new Error(
			`${AUTH_SECRET} is not set on Worker "${workerName}". Add it once in the Cloudflare ` +
				'dashboard (Workers & Pages → the Worker → Settings → Variables and Secrets) with a ' +
				'strong random value, then run the deploy again. Never regenerate it per deploy.'
		);
	}
	await deployAppWorker(deps, { createAuthSecret });

	console.log(`Deployment to ${target} complete.`);
}

async function main() {
	let parsed;
	try {
		parsed = parseArgs(process.argv.slice(2));
	} catch (error) {
		console.error(error.message);
		console.error(`\n${HELP}`);
		process.exit(1);
	}
	if (parsed.help) {
		console.log(HELP);
		return;
	}
	const ci = parsed.flow === 'workers-builds' || parsed.flow === 'button';
	const env = ci ? process.env : cliEnv();
	await runDeploy(parsed, defaultDeps(env), env);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	main().catch((error) => {
		console.error(`[ERROR] ${error.message}`);
		process.exit(1);
	});
}
