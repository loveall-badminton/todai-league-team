import { command, query } from '$app/server';
import { createLayeredJsonCache } from '#lib/server/layeredCache.ts';
import { CACHE_TTL, ScheduleDataSchema } from '#lib/server/cacheSchemas.ts';
import { getScheduleData, type ScheduleData } from '#lib/server/services/livePageService.ts';

const scheduleCache = createLayeredJsonCache({
	namespace: 'schedule-page',
	version: 1,
	schema: ScheduleDataSchema,
	ttlSeconds: CACHE_TTL.schedule,
	tags: ['live', 'schedule'],
	invalidateOn: ['schedule', 'standings', 'finals']
});

function loadSchedule(fresh: boolean) {
	return scheduleCache.remember({}, () => getScheduleData() as Promise<ScheduleData>, { fresh });
}

export const getSchedulePageData = query(() => loadSchedule(false));

/**
 * 取りこぼしを取り返す取り直し(WebSocket につながった直後など)。エッジキャッシュは
 * 失効を知らないので通さずに読む。結果は呼び出し側が getSchedulePageData().set() で入れる。
 * query にしないのは、同じ引数の query は前の結果が残っているとリクエストせずにそれを返すため
 */
export const getFreshSchedulePageData = command(() => loadSchedule(true));
