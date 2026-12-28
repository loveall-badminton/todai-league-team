// 手元でアプリとリアルタイム用 Worker を一緒に動かす。
//
//   node scripts/local.mjs dev       vite dev(5173)。ソースの変更がすぐ反映される
//   node scripts/local.mjs preview   本番と同じビルドを vite preview(4173)で動かす
//   node scripts/local.mjs e2e       preview と同じだが、毎回空にした別の D1 とポート 4177 で動かす(playwright が使う)
//
// アプリは Durable Object をリアルタイム用 Worker(workers/realtime、cf dev)に持たせているので、
// 2 つのプロセスを立てる。アプリは手元の dev registry 経由でリアルタイム用 Worker を見つける。
// 両方に同じ registry と同じデータの置き場所(D1)を渡す。
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { connect } from 'node:net';
import path from 'node:path';
import { parseEnv } from 'node:util';

const ROOT = path.resolve(import.meta.dirname, '..');
// cloudflare.environments.ts の LOCAL_D1_ID
const LOCAL_D1_ID = '00000000-0000-4000-8000-00000000d1d1';
// 手元の mode。cloudflare.environments.ts では本番の名前で D1 だけ LOCAL_D1_ID になる
const MODE = 'development';

// inspectorPort: wrangler が空きを探すと、同時に起動する vite 側と取り合って
// "Address already in use" で落ちることがあるので決め打ちにする
const LOCAL = {
	state: '.cloudflare/state',
	registry: '.cloudflare/registry',
	appPort: 4173,
	realtimePort: 4176,
	inspectorPort: 9236
};
const COMMANDS = {
	dev: LOCAL,
	preview: LOCAL,
	// e2e はほかの dev サーバーと混ざらないよう、データも registry も分けて毎回消す
	e2e: {
		state: '.cloudflare/e2e-state',
		registry: '.cloudflare/e2e-registry',
		// pnpm preview(4173)を動かしたままでも e2e が走るよう、別のポートにする
		appPort: 4177,
		realtimePort: 4175,
		inspectorPort: 9235,
		reset: true
	}
};

const command = process.argv[2];
const options = COMMANDS[command];
if (!options) {
	console.error('Usage: node scripts/local.mjs <dev|preview|e2e>');
	process.exit(1);
}

const stateDir = path.join(ROOT, options.state);
const registryDir = path.join(ROOT, options.registry);

/** @type {NodeJS.ProcessEnv} */
const env = {
	...process.env,
	// 手元で動く Worker の一覧の置き場所。wrangler(cf dev と vite dev)は WRANGLER_REGISTRY_PATH、
	// Vite プラグイン(vite preview)は CLOUDFLARE_DEV_REGISTRY_PATH を読み、既定の場所も違う
	WRANGLER_REGISTRY_PATH: registryDir,
	CLOUDFLARE_DEV_REGISTRY_PATH: registryDir,
	// vite.config.ts が adapter の persistState に渡す
	CLOUDFLARE_PERSIST_TO: stateDir,
	// 手元のトレースの保存(Local Explorer の Observability タブ)を止める。アプリとリアルタイム用
	// Worker の 2 つのプロセスが同じ保存先の SQLite に書いて SQLITE_BUSY になり、ログに
	// "error exporting spans to the OTLP collector" が出続けるため。使うときは
	// X_LOCAL_OBSERVABILITY=true を付けて起動する
	X_LOCAL_OBSERVABILITY: process.env.X_LOCAL_OBSERVABILITY ?? 'false'
};

if (command === 'dev') {
	// vite dev の adapter は wrangler の getPlatformProxy でバインディングを作り、シークレットを
	// .dev.vars でなく process.env から読む。preview と同じく .dev.vars の値を使えるようにする
	const devVars = path.join(ROOT, '.dev.vars');
	if (existsSync(devVars)) {
		for (const [key, value] of Object.entries(parseEnv(readFileSync(devVars, 'utf8')))) {
			env[key] ??= value;
		}
	}
}

function runOrExit(cmd, args, extra = {}) {
	const result = spawnSync(cmd, args, { cwd: ROOT, env, stdio: 'inherit', ...extra });
	if (result.status !== 0) process.exit(result.status ?? 1);
}

// Vite は同じプロジェクトの preview を 2 つ同時に動かせない。pnpm preview が動いていると、
// e2e はビルドと D1 の準備のあとで失敗するので、始める前に理由を出して止める
if (command === 'e2e' && (await isListening(LOCAL.appPort))) {
	console.error(
		`[local] ポート ${LOCAL.appPort} で pnpm preview が動いています。止めてから e2e を実行してください(Vite は preview を同時に 2 つ動かせません)`
	);
	process.exit(1);
}

if (options.reset) {
	rmSync(stateDir, { recursive: true, force: true });
	rmSync(registryDir, { recursive: true, force: true });
}

if (command !== 'dev') {
	console.log(`[local] Building (mode ${MODE})...`);
	runOrExit('pnpm', ['exec', 'vite', 'build', '--mode', MODE]);
}

console.log('[local] Applying D1 migrations to the local database...');
runOrExit(
	'pnpm',
	[
		'exec',
		'cf',
		'd1',
		'migrations',
		'apply',
		LOCAL_D1_ID,
		'--local',
		'--persist-to',
		stateDir,
		'--dir',
		'drizzle',
		'--mode',
		MODE
	],
	// 確認のプロンプトを出さない
	{ env: { ...env, CI: 'true' } }
);

/** @type {import('node:child_process').ChildProcess[]} */
const children = [];

function start(cmd, args, cwd) {
	const child = spawn(cmd, args, { cwd, env, stdio: 'inherit' });
	children.push(child);
	child.on('exit', (code, signal) => {
		// 片方が落ちたら、もう片方も止めて終わる
		stopAll();
		process.exit(code ?? (signal ? 1 : 0));
	});
	return child;
}

function stopAll() {
	for (const child of children) {
		if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
	}
}

for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
	process.on(signal, () => {
		stopAll();
		process.exit(0);
	});
}

console.log(`[local] Starting the realtime Worker on port ${options.realtimePort}...`);
// cf dev は --persist-to を受け付けないので、-- の後ろで wrangler dev に渡す
start(
	'pnpm',
	[
		'exec',
		'cf',
		'dev',
		'--mode',
		MODE,
		'--',
		'--persist-to',
		stateDir,
		'--port',
		String(options.realtimePort),
		'--inspector-port',
		String(options.inspectorPort)
	],
	path.join(ROOT, 'workers/realtime')
);

// リアルタイム用 Worker が待ち受けを始めてから app を起動する。
// 同時に起動すると、両方の Miniflare がポートを取り合うことがある
await waitForPort(options.realtimePort, 120_000);

if (command === 'dev') {
	start('pnpm', ['exec', 'vite', 'dev', '--mode', MODE, ...process.argv.slice(3)], ROOT);
} else {
	start(
		'pnpm',
		['exec', 'vite', 'preview', '--port', String(options.appPort), '--strictPort'],
		ROOT
	);
}

/**
 * @param {number} port
 * @returns {Promise<boolean>}
 */
function isListening(port) {
	return new Promise((resolve) => {
		const socket = connect({ host: '127.0.0.1', port });
		socket.once('connect', () => {
			socket.destroy();
			resolve(true);
		});
		socket.once('error', () => resolve(false));
	});
}

/**
 * @param {number} port
 * @param {number} timeoutMs
 */
async function waitForPort(port, timeoutMs) {
	const deadline = Date.now() + timeoutMs;
	while (Date.now() < deadline) {
		if (await isListening(port)) return;
		await new Promise((resolve) => setTimeout(resolve, 250));
	}
	console.error(`[local] The realtime Worker did not listen on port ${port} in time`);
	stopAll();
	process.exit(1);
}
