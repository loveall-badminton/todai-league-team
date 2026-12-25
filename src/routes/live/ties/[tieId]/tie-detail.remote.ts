import { command, query } from '$app/server';
import * as v from 'valibot';
import { createLayeredJsonCache } from '#lib/server/layeredCache.ts';
import {
	CACHE_TTL,
	ScoreProgressionDataSchema,
	TiePageDataSchema
} from '#lib/server/cacheSchemas.ts';
import { getTiePageData } from '#lib/server/services/liveBoardService.ts';
import { getScoreProgressionWithRubbersForTie } from '#lib/server/services/livePageService.ts';
import { matchScopesForRubbers } from '#lib/realtime/cacheScopes.ts';

// 存在しない tie の null も含めてキャッシュし、ヒット時に D1 を触らないようにする
const tieDetailCache = createLayeredJsonCache({
	namespace: 'tie-detail',
	version: 2,
	schema: v.nullable(TiePageDataSchema),
	ttlSeconds: CACHE_TTL.tieDetail,
	tags: ['live', 'tie'],
	invalidateOn: ['score', 'schedule']
});

const progressionCache = createLayeredJsonCache({
	namespace: 'tie-progression',
	version: 1,
	schema: ScoreProgressionDataSchema,
	ttlSeconds: CACHE_TTL.tieProgression,
	tags: ['live', 'tie'],
	invalidateOn: ['score']
});

// 運営承認済み・中止の tie はもう変わらないため、エッジ TTL を延長して
// 閲覧のたびの再計算(Workers 内サブリクエスト)を抑える。
// DO 層のトピック失効は効き続けるので、万一変更されても数分で追従する。
const SETTLED_TIE_TTL_SECONDS = 300;
const settledTieTtl = (data: { tie: { status: string } } | null) =>
	data && ['confirmed', 'cancelled'].includes(data.tie.status)
		? SETTLED_TIE_TTL_SECONDS
		: undefined;

// スコア更新は試合単位で届くため、この tie の試合のスコアが変わったときだけ失効させる
// (以前は他の対抗戦の1点でも全部失効していた)。ルバーの試合が未確定なら全体依存のまま。
function loadTieDetail(tieId: string, fresh: boolean) {
	return tieDetailCache.remember({ parts: [tieId] }, () => getTiePageData(tieId), {
		ttlSecondsFor: settledTieTtl,
		scopesFor: (data) => (data ? matchScopesForRubbers(data.rubbers) : null),
		fresh
	});
}

function loadTieProgression(tieId: string, fresh: boolean) {
	return progressionCache.rememberScoped(
		{ parts: [tieId] },
		async () => {
			const { progression, rubbers } = await getScoreProgressionWithRubbersForTie(tieId);
			return { value: progression, scopes: matchScopesForRubbers(rubbers) };
		},
		{ fresh }
	);
}

export const getTieDetail = query(v.string(), (tieId) => loadTieDetail(tieId, false));
export const getTieProgression = query(v.string(), (tieId) => loadTieProgression(tieId, false));

// 取りこぼしを取り返す取り直し。エッジキャッシュを通さない(live.remote.ts の getFreshSchedulePageData と同じ)
export const getFreshTieDetail = command(v.string(), (tieId) => loadTieDetail(tieId, true));
export const getFreshTieProgression = command(v.string(), (tieId) =>
	loadTieProgression(tieId, true)
);
