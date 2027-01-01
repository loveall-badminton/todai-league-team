// 対抗戦(tie)の開始・開始の取り消し・確定。
// 試合の作成は rubberMatchFactory、結果の再計算は tieResultService、
// 打ち切りとキャンセルは tieCancellationService にある。
import { now as nowIso } from '#lib/utils/now.ts';
import { eq, inArray } from 'drizzle-orm';
import { getRequestDb } from '#lib/server/db/request.ts';
import { batchAll } from '#lib/server/db/utils.ts';
import { expectStatus } from '#lib/server/db/statusGuard.ts';
import { buildCreateMatchWithPlayersStatements } from '#lib/server/repositories/matchRepository.ts';
import { lineupSubmissions, matches, rubbers, scoringRules, ties } from '#lib/server/db/schema.ts';
import { lineupMachine } from '#lib/domain/lineupStatus.ts';
import { tieMachine } from '#lib/domain/tieProgress.ts';
import { rubberMachine } from '#lib/domain/matchStatus.ts';
import { ensureInternalTournament } from './tokyoLeagueSetupService';
import { buildRevealLineupsStatements } from './lineupService';
import { buildRubberMatchInput, loadRubberPlayers } from './rubberMatchFactory';
import { recalculateTieResult } from './tieResultService';

/** 両チームのオーダー承認後に対抗戦を始める。オーダーを公開し、未作成の試合を作る */
export async function startTie(tieId: string, options: { now?: string } = {}) {
	const db = getRequestDb();
	const now = options.now ?? nowIso();
	const tie = await db.query.ties.findFirst({ where: eq(ties.id, tieId) });
	if (!tie) throw new Error('対戦が見つかりません');

	const submissions = await db
		.select()
		.from(lineupSubmissions)
		.where(eq(lineupSubmissions.tieId, tieId));
	const ready =
		submissions.length >= 2 &&
		submissions.every((submission) => ['locked', 'revealed'].includes(submission.status));
	if (!ready) throw new Error('両チームのオーダー承認が必要です');
	const playing = tieMachine.transition(tie.status, 'start');

	const allRubbers = await db.select().from(rubbers).where(eq(rubbers.tieId, tieId));
	// 同時に 2 回押されたら、あとの方は断る(試合が 2 つずつ作られないように)
	const statements: Parameters<typeof db.batch>[0][number][] = [
		expectStatus(db, ties, tieId, tie.status)
	];
	await ensureInternalTournament(now);

	if (!tie.lineupsRevealedAt) {
		statements.push(...buildRevealLineupsStatements(db, tieId, submissions, now));
	}

	const resolvePlayers = await loadRubberPlayers(db, submissions);
	const scoringRuleIds = [...new Set(allRubbers.map((rubber) => rubber.scoringRuleId))];
	const scoringRuleRows =
		scoringRuleIds.length > 0
			? await db.select().from(scoringRules).where(inArray(scoringRules.id, scoringRuleIds))
			: [];
	const scoringRuleById = new Map(scoringRuleRows.map((rule) => [rule.id, rule]));

	for (const rubber of allRubbers) {
		if (rubber.matchId) {
			// 先に試合を作ってあった種目は、まだ準備前の状態なら準備済みにするだけ
			const prepared = rubberMachine.next(rubber.status, 'prepare');
			if (prepared) {
				statements.push(
					db
						.update(rubbers)
						.set({ status: prepared, updatedAt: now })
						.where(eq(rubbers.id, rubber.id))
				);
			}
			continue;
		}
		const scheduled = rubberMachine.transition(
			rubber.status,
			'prepare',
			'打ち切った種目があるため開始できません'
		);
		const scoringRule = scoringRuleById.get(rubber.scoringRuleId);
		if (!scoringRule) throw new Error('Scoring rule not found');

		const input = buildRubberMatchInput({ tie, rubber, scoringRule, resolvePlayers, now });
		const prepared = buildCreateMatchWithPlayersStatements(db, input);
		statements.push(...prepared.statements);
		statements.push(
			db
				.update(rubbers)
				.set({ matchId: prepared.matchId, status: scheduled, updatedAt: now })
				.where(eq(rubbers.id, rubber.id))
		);
	}

	statements.push(
		db
			.update(ties)
			.set({ status: playing, actualStartAt: tie.actualStartAt ?? now, updatedAt: now })
			.where(eq(ties.id, tieId))
	);

	await batchAll(db, statements);
}

// startTie の取り消し。まだ得点が入っていない(全ラバー scheduled のまま)場合に限り、
// 作成済み match を削除してオーダー承認済み(lineup_submitted)の状態まで巻き戻す。
export async function unstartTie(tieId: string, now = nowIso()) {
	const db = getRequestDb();
	const tie = await db.query.ties.findFirst({ where: eq(ties.id, tieId) });
	if (!tie) throw new Error('対戦が見つかりません');
	const lineupSubmitted = tieMachine.transition(tie.status, 'unstart');

	const [rubberRows, submissions] = await db.batch([
		db.select().from(rubbers).where(eq(rubbers.tieId, tieId)),
		db.select().from(lineupSubmissions).where(eq(lineupSubmissions.tieId, tieId))
	]);
	if (rubberRows.some((rubber) => !rubberMachine.can(rubber.status, 'unprepare'))) {
		throw new Error('スコアが入力された種目があるため開始を取り消せません');
	}

	// 読んだあとに得点が入っていたら断る(種目の状態も読んだときのままか確かめる)
	const statements: Parameters<typeof db.batch>[0][number][] = [
		expectStatus(db, ties, tieId, tie.status),
		...rubberRows.map((rubber) => expectStatus(db, rubbers, rubber.id, rubber.status))
	];

	for (const rubber of rubberRows) {
		if (rubber.matchId) statements.push(db.delete(matches).where(eq(matches.id, rubber.matchId)));
		statements.push(
			db
				.update(rubbers)
				.set({
					matchId: null,
					status: rubberMachine.transition(rubber.status, 'unprepare'),
					winnerSide: null,
					updatedAt: now
				})
				.where(eq(rubbers.id, rubber.id))
		);
	}

	for (const submission of submissions) {
		statements.push(
			db
				.update(lineupSubmissions)
				.set({
					status: lineupMachine.transition(submission.status, 'unreveal'),
					revealedAt: null,
					updatedAt: now
				})
				.where(eq(lineupSubmissions.id, submission.id))
		);
	}

	statements.push(
		db
			.update(ties)
			.set({
				status: lineupSubmitted,
				lineupsRevealedAt: null,
				actualStartAt: null,
				teamScoreA: 0,
				teamScoreB: 0,
				winnerTeamId: null,
				updatedAt: now
			})
			.where(eq(ties.id, tieId))
	);

	await batchAll(db, statements);
}

export async function confirmTie(tieId: string, now = nowIso()) {
	const db = getRequestDb();
	const { status } = await recalculateTieResult(tieId, now);
	const confirmed = tieMachine.transition(status, 'confirm');
	await batchAll(db, [
		expectStatus(db, ties, tieId, status),
		db.update(ties).set({ status: confirmed, updatedAt: now }).where(eq(ties.id, tieId))
	]);
}
