/**
 * Storybook の見本に使う、チームの「オーダー/審判」画面とライブの進行表のデータ(架空のチーム)。
 * 時刻は会場の時刻("08:30" の形)。見本の「いま」は 10:00 とする。
 *
 * 画面が読む項目だけを入れ、残りの項目は型の上で省く(as unknown as)。
 */
import type { ComponentProps } from 'svelte';
import type LineupTasks from '../../routes/live/tasks/LineupTasks.svelte';
import type OfficiatingTasks from '../../routes/live/tasks/OfficiatingTasks.svelte';
import type { ScheduleData } from '#lib/server/services/livePageService.ts';

type LineupTies = ComponentProps<typeof LineupTasks>['ties'];
type OfficiatingProps = ComponentProps<typeof OfficiatingTasks>;

export const myTeamId = 't1';

/** 見本の「いま」(10:00)から、"HH:mm" の時刻までの分 */
export function remainingMinFrom10(target: string | null | undefined): number | null {
	if (!target) return null;
	const [h, m] = target.split(':').map(Number);
	return h * 60 + m - 10 * 60;
}

function taskTie(
	id: string,
	teamBName: string,
	status: string,
	scheduledStartAt: string | null,
	lineupDueAt: string | null
) {
	return {
		id,
		tieCode: id.toUpperCase(),
		teamAId: myTeamId,
		teamBId: `${id}-b`,
		teamAName: '赤門クラブ',
		teamBName,
		status,
		scheduledStartAt,
		lineupDueAt
	};
}

/** オーダーの提出: 締め切りを過ぎたもの、迫っているもの、余裕のあるもの、提出済み、終わったもの */
export const lineupTies = [
	taskTie('a-4', '弥生ウィングス', 'lineup_pending', '10:10', '09:55'),
	taskTie('a-5', '本郷シャトルズ', 'lineup_pending', '10:25', '10:15'),
	taskTie('a-6', '駒場BC', 'lineup_pending', '11:40', '11:30'),
	taskTie('a-3', '駒場BC', 'lineup_submitted', '09:40', '09:30'),
	taskTie('a-1', '本郷シャトルズ', 'confirmed', '08:30', '08:20')
] as unknown as LineupTies;

function officiatingTie(
	id: string,
	teamAName: string,
	teamBName: string,
	status: string,
	at: string
) {
	return { ...taskTie(id, teamBName, status, at, null), teamAName };
}

/** 審判の担当: 進行中の対戦(1 種目は終了)、まだ始まっていない対戦、全部終わった対戦 */
export const officiatingTies = [
	officiatingTie('b-2', '教育学部', '数理科学', 'playing', '09:30'),
	officiatingTie('b-5', '工学部', '法学部', 'lineup_submitted', '10:05'),
	officiatingTie('b-8', '文学部', '理学部', 'lineup_pending', '11:20'),
	officiatingTie('b-9', '農学部', '薬学部', 'scheduled', '13:00'),
	officiatingTie('b-1', '医学部', '経済学部', 'confirmed', '08:30')
] as unknown as OfficiatingProps['ties'];

function rubber(tieId: string, code: string, status: string, refereeName: string | null) {
	return {
		id: `${tieId}-${code}`,
		code,
		status,
		matchId: `match-${tieId}-${code}`,
		refereeName
	};
}

export const officiatingRubbers = {
	'b-2': [
		rubber('b-2', 'WD1', 'confirmed', '山田'),
		rubber('b-2', 'XD1', 'playing', '佐藤'),
		rubber('b-2', 'MD3', 'scheduled', null)
	],
	'b-5': [],
	'b-8': [],
	'b-9': [],
	'b-1': [rubber('b-1', 'WD1', 'confirmed', '鈴木'), rubber('b-1', 'XD1', 'confirmed', '鈴木')]
} as unknown as OfficiatingProps['rubbersByTieId'];

function scheduleTie(
	id: string,
	phase: string,
	teamA: [string, string],
	teamB: [string, string],
	status: string,
	scheduledStartAt: string,
	score: [number, number] = [0, 0]
): ScheduleData[number] {
	const [scoreA, scoreB] = score;
	return {
		id,
		tieCode: id.toUpperCase(),
		teamAId: teamA[0],
		teamBId: teamB[0],
		teamAName: teamA[1],
		teamBName: teamB[1],
		winnerTeamId: status === 'confirmed' ? (scoreA > scoreB ? teamA[0] : teamB[0]) : null,
		scheduledStartAt,
		lineupDueAt: null,
		status,
		teamScoreA: scoreA,
		teamScoreB: scoreB,
		phase,
		updatedAt: '2026-12-25T00:00:00.000Z'
	} as ScheduleData[number];
}

const akamon: [string, string] = [myTeamId, '赤門クラブ'];
const hongo: [string, string] = ['t2', '本郷シャトルズ'];
const komaba: [string, string] = ['t3', '駒場BC'];
const yayoi: [string, string] = ['t4', '弥生ウィングス'];

/** ライブの進行表: A リーグの途中(終わった対戦、進行中、オーダー待ち、予定) */
export const scheduleTies: ScheduleData = [
	scheduleTie('a-1', 'group_a', akamon, hongo, 'confirmed', '08:30', [3, 2]),
	scheduleTie('a-2', 'group_a', komaba, yayoi, 'confirmed', '08:30', [1, 3]),
	scheduleTie('a-3', 'group_a', akamon, komaba, 'playing', '09:40', [1, 1]),
	scheduleTie('a-4', 'group_a', hongo, yayoi, 'lineup_submitted', '09:40'),
	{
		...scheduleTie('a-5', 'group_a', akamon, yayoi, 'lineup_pending', '10:25'),
		lineupDueAt: '10:15'
	},
	scheduleTie('a-6', 'group_a', hongo, komaba, 'scheduled', '11:10')
];

/** A リーグが終わり、準決勝が始まったところ。決勝と 3 位決定戦は日程の順では先に来るが、表では後ろに並ぶ */
export const scheduleTiesAfterLeague: ScheduleData = [
	scheduleTie('f-1', 'final', akamon, hongo, 'scheduled', '15:00'),
	scheduleTie('3p-1', 'third_place', yayoi, komaba, 'scheduled', '15:00'),
	scheduleTie('a-1', 'group_a', akamon, hongo, 'confirmed', '08:30', [3, 2]),
	scheduleTie('a-2', 'group_a', komaba, yayoi, 'finished', '08:30', [1, 3]),
	scheduleTie('sf-1', 'semifinal', akamon, yayoi, 'playing', '13:00', [2, 1]),
	scheduleTie('sf-2', 'semifinal', hongo, komaba, 'lineup_submitted', '13:00')
];
