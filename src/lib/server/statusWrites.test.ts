/**
 * サーバーのコードが状態(status)を書き換えるときは、状態遷移の表(src/lib/stateMachine)で決めた値を書く。
 * `.set({ status: 'playing' })` のように文字で直接書くと、表を通らずに状態が変わり、移れないはずの移り方が
 * 起きても気づけない。表で決めた値を変数で渡す(`status: tieMachine.transition(tie.status, 'start')`)。
 * 同じ batch に expectStatus(db/statusGuard.ts)も入れて、読んだあとに状態が変わっていたら断る。
 * 新しく作る行の初めの状態(insert の values)は、この決まりの外。
 */
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { describe, expect, test } from 'vitest';

const files = execFileSync('git', ['ls-files', 'src/lib/server', 'workers'], { encoding: 'utf8' })
	.split('\n')
	.filter((file) => /\.ts$/.test(file) && !/\.(test|spec)\.ts$/.test(file));

/** `.set({ … })` の中身。入れ子の {} はないものとして、最初の } までを見る */
const SET_BLOCK = /\.set\(\s*\{([^}]*)\}/g;
const LITERAL_STATUS = /(?<![\w.])status:\s*['"`]/;

describe('status writes go through a state machine', () => {
	test('no .set() writes a status as a literal', () => {
		const found: string[] = [];
		for (const file of files) {
			const source = readFileSync(file, 'utf8');
			for (const match of source.matchAll(SET_BLOCK)) {
				if (!LITERAL_STATUS.test(match[1])) continue;
				const line = source.slice(0, match.index).split('\n').length;
				found.push(`${file}:${line}`);
			}
		}
		expect(found).toEqual([]);
	});

	test('the scan finds the files it checks', () => {
		expect(files).toContain('src/lib/server/services/tieOperationService.ts');
	});
});
