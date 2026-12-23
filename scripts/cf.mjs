// cf を、.env の CLOUDFLARE_ACCOUNT_ID を読んでから呼ぶ。cf は .env を読まず、アカウントが
// 複数あると選べずに止まるため。今のディレクトリのまま動くので、各 Worker のディレクトリからも使える。
//   node scripts/cf.mjs workers secrets list --worker todai-league
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { cliEnv } from './deploy.mjs';

const cf = path.resolve(import.meta.dirname, '../node_modules/.bin/cf');
const result = spawnSync(cf, process.argv.slice(2), { env: cliEnv(), stdio: 'inherit' });
process.exit(result.status ?? 1);
