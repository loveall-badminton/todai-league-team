import { command, query } from '$app/server';
import { createLayeredJsonCache } from '#lib/server/layeredCache.ts';
import { CACHE_TTL, StandingsDataSchema } from '#lib/server/cacheSchemas.ts';
import { getStandingsData } from '#lib/server/services/livePageService.ts';

const standingsCache = createLayeredJsonCache({
	namespace: 'standings-page',
	version: 1,
	schema: StandingsDataSchema,
	ttlSeconds: CACHE_TTL.standings,
	tags: ['live', 'standings'],
	invalidateOn: ['standings', 'schedule']
});

export const getStandingsPageData = query(() => standingsCache.remember({}, getStandingsData));

/** 取りこぼしを取り返す取り直し。エッジキャッシュを通さない(live.remote.ts の getFreshSchedulePageData と同じ) */
export const getFreshStandingsPageData = command(() =>
	standingsCache.remember({}, getStandingsData, { fresh: true })
);
