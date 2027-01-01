import { and, eq, getTableName, ne } from 'drizzle-orm';
import type { SQLiteColumn, SQLiteTable } from 'drizzle-orm/sqlite-core';
import type { RequestDb } from '#lib/server/repositories/matchStateStore.ts';

// 状態を書き換えるときの「読んでから書くまでのあいだに、ほかの操作が先に書いた」を防ぐ。
// サービスは行を読み、状態遷移の表(transition)で行き先を決めてから書く。その間に別の端末が同じ行の状態を
// 変えていたら、古い状態を元にした書き込みになる(2 人が同時に「開始」を押すと試合が 2 つずつ作られる、など)。
// expectStatus を同じ batch に入れておくと、そのときは batch ごと取り消され、StatusConflictError になる。

type StatusTable = SQLiteTable & { id: SQLiteColumn; status: SQLiteColumn };

export const STATUS_CONFLICT_MESSAGE =
	'ほかの操作で先に状態が変わりました。画面を読み直してから、もう一度お試しください';

/** 読んだあとに、ほかの操作が同じ行の状態を変えていた。message は画面にそのまま出る */
export class StatusConflictError extends Error {
	constructor(
		readonly table: string,
		readonly id: string,
		readonly expected: string
	) {
		super(STATUS_CONFLICT_MESSAGE);
		this.name = 'StatusConflictError';
	}
}

type Guard = { table: string; id: string; expected: string };
const guards = new WeakMap<object, Guard>();

/**
 * 行の状態が、読んだときの from のままであることを確かめる文。batch に入れて使い、batch は batchAll で送る。
 *
 * D1 の batch は 1 つのトランザクションで、1 文でも失敗すると全部取り消される。この文は、状態が from でない
 * ときだけ、その行を同じ表にもう一度入れようとする。主キー(か別の一意の索引)が重なって必ず失敗するので、
 * batch ごと取り消される。同じ batch で、守っている表に一意の値が重なる行を別に入れると、それも食い違いと見なす。
 * 状態が from のままなら、何も入れずに通る。batch の先頭に置く
 */
export function expectStatus(db: RequestDb, table: StatusTable, id: string, from: string) {
	// 同じ表から同じ行を選んで入れ直す(db.run の生の SQL は batch に入れられないので、クエリビルダーで組む)
	const statement = db.insert(table).select(
		db
			.select()
			.from(table)
			.where(and(eq(table.id, id), ne(table.status, from)))
	);
	guards.set(statement, { table: getTableName(table), id, expected: from });
	return statement;
}

/** batch の中の expectStatus が失敗したのなら、その内容。ほかの失敗なら null */
export function findFailedGuard(error: unknown, statements: readonly object[]): Guard | null {
	const inBatch = statements.map((s) => guards.get(s)).filter((g): g is Guard => g !== undefined);
	if (inBatch.length === 0) return null;
	const seen = new Set<unknown>();
	let current: unknown = error;
	// drizzle は D1 のエラーを cause に包むので、たどって調べる
	while (current instanceof Error && !seen.has(current)) {
		// 行をそのまま入れ直すので、主キーより先に別の一意の索引(tie_code など)で断られることもある
		const failed = /UNIQUE constraint failed: (\w+)\./.exec(current.message);
		if (failed) return inBatch.find((g) => g.table === failed[1]) ?? null;
		seen.add(current);
		current = current.cause;
	}
	return null;
}
