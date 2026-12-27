import {
	COURT_BLOCKS,
	RUBBER_DEFINITIONS,
	VENUES,
	type TiePhase,
	type VenueCode
} from './tokyoLeague';
import * as v from 'valibot';
import { CourtNumbersSchema } from './schemas';

export const phaseLabel = (phase: string) => {
	const labels: Record<TiePhase, string> = {
		group_a: 'Aリーグ',
		group_b: 'Bリーグ',
		semifinal: '準決勝',
		final: '決勝',
		third_place: '3位決定戦',
		fifth_place: '5位決定戦',
		ranking_tiebreaker: '順位決定再試合'
	};
	return labels[phase as TiePhase] ?? phase;
};

/** 対戦の状態の名前。バッジ・絞り込み・運営ホームのどこでもこの名前を使う */
export const tieStatusLabel = (status: string) => {
	const labels: Record<string, string> = {
		scheduled: '予定',
		lineup_pending: 'オーダー未提出',
		lineup_submitted: 'オーダー承認待ち',
		called: '呼出中',
		warmup: '練習中',
		playing: '進行中',
		interval: 'インターバル',
		suspended: '中断中',
		finished: '結果確認待ち',
		forfeited: '棄権',
		retired: 'リタイア',
		confirmed: '確定',
		cancelled: '中止'
	};
	return labels[status] ?? status;
};

/**
 * 観戦者に見せる対戦の状態。オーダーの提出や結果の確認といった運営の手続きは見せず、
 * 予定・進行中・終了・中止の 4 つにまとめる。返す値は対戦の状態なので、色は statusTone で決まる
 */
export function spectatorTieStatus(
	status: string
): 'scheduled' | 'playing' | 'confirmed' | 'cancelled' {
	switch (status) {
		case 'playing':
			return 'playing';
		case 'finished':
		case 'confirmed':
			return 'confirmed';
		case 'cancelled':
			return 'cancelled';
		default:
			return 'scheduled';
	}
}

const SPECTATOR_TIE_STATUS_LABELS = {
	scheduled: '予定',
	playing: '進行中',
	confirmed: '終了',
	cancelled: '中止'
} as const;

/** 観戦者向けの対戦の状態名(予定・進行中・終了・中止) */
export function spectatorTieStatusLabel(status: string): string {
	return SPECTATOR_TIE_STATUS_LABELS[spectatorTieStatus(status)];
}

export const matchStatusLabel = (status: string) => {
	const labels: Record<string, string> = {
		scheduled: '開始前',
		called: '呼出中',
		warmup: '練習中',
		playing: '進行中',
		interval: 'インターバル',
		suspended: '中断中',
		finished: '終了',
		confirmed: '確定',
		forfeited: '棄権',
		retired: 'リタイア',
		cancelled: '中止'
	};
	return labels[status] ?? status;
};

export const rubberStatusLabel = (status: string) => {
	const labels: Record<string, string> = {
		not_ready: '未割当',
		ready: '準備完了',
		scheduled: '予定',
		playing: '進行中',
		finished: '結果確認待ち',
		confirmed: '確定',
		forfeited: '棄権',
		retired: 'リタイア',
		skipped: 'スキップ',
		cancelled: '中止'
	};
	return labels[status] ?? status;
};

export const submissionStatusLabel = (status: string | null | undefined) => {
	const labels: Record<string, string> = {
		draft: '下書き',
		submitted: '提出済',
		locked: '確認済',
		revealed: '公開済'
	};
	return status ? (labels[status] ?? status) : '未入力';
};

export const tiebreakerStatusLabel = (status: string) => {
	const labels: Record<string, string> = {
		scheduled: '予定',
		playing: '進行中',
		finished: '終了'
	};
	return labels[status] ?? status;
};

export const venueLabel = (venue: string | null | undefined) => {
	const labels: Record<VenueCode, string> = {
		first_gym: '第一体育館',
		second_gym: '第二体育館'
	};
	return venue ? (labels[venue as VenueCode] ?? venue) : '未設定';
};

export const courtDisplayLabel = (
	venue: string | null | undefined,
	courtBlockCode: string | null | undefined
): string => {
	const vLabel = venue ? venueLabel(venue) : null;
	if (!courtBlockCode) return vLabel ?? '未設定';
	try {
		const raw = JSON.parse(courtBlockCode);
		const result = v.safeParse(CourtNumbersSchema, raw);
		if (result.success && result.output.length > 0) {
			return `${vLabel ?? ''} ${result.output.map((c) => `${c}コート`).join('・')}`.trim();
		}
	} catch {
		const block = COURT_BLOCKS.find((b) => b.code === courtBlockCode);
		if (block) return block.label;
	}
	return vLabel ?? '未設定';
};

export const courtBlockLabel = (code: string | null | undefined) => {
	if (!code) return '未設定';
	try {
		const raw = JSON.parse(code);
		const result = v.safeParse(CourtNumbersSchema, raw);
		if (result.success && result.output.length > 0) {
			return result.output.map((c) => `${c}コート`).join('・');
		}
	} catch {
		// ignore
	}
	return COURT_BLOCKS.find((block) => block.code === code)?.label ?? '未設定';
};

export const rubberLabel = (code: string) =>
	RUBBER_DEFINITIONS.find((rubber) => rubber.code === code)?.label ?? code;

/** 狭い画面向けの種目名(WD、XD、MD3、MD2、MD1) */
export const rubberShortLabel = (code: string) =>
	RUBBER_DEFINITIONS.find((rubber) => rubber.code === code)?.shortLabel ?? code;

export const genderLabel = (gender: string) => {
	const labels: Record<string, string> = {
		male: '男性',
		female: '女性',
		unknown: '未設定'
	};
	return labels[gender] ?? gender;
};

export const venueCourtCount = (venue: string | null | undefined): number =>
	VENUES.find((v) => v.code === venue)?.courtCount ?? 0;

export const parseCourts = (courtBlockCode: string | null | undefined): number[] => {
	if (!courtBlockCode) return [];
	try {
		const raw = JSON.parse(courtBlockCode);
		if (Array.isArray(raw)) {
			const numbers = raw.map(Number).filter((n) => Number.isFinite(n));
			const result = v.safeParse(CourtNumbersSchema, numbers);
			if (result.success) return result.output.filter((n) => n > 0);
		}
	} catch {
		const block = COURT_BLOCKS.find((b) => b.code === courtBlockCode);
		if (block) return [...block.courtNumbers];
	}
	return [];
};
