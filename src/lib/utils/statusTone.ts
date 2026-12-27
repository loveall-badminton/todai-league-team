/**
 * 状態の見た目の決まり。対戦・種目・試合・オーダー提出のどの状態も、
 * まず6つのトーンのどれかに分け、色はトーンから決める。
 * 画面ごとに状態と色の対応を書かない。
 *
 * - upcoming:  まだ先(予定・下書き)
 * - waiting:   チームや審判の動き待ち(オーダー未提出・呼出中・提出済み)
 * - attention: 運営の対応待ち(オーダー承認待ち・結果確認待ち・中断)
 * - live:      いま試合中
 * - done:      終わって確定した(確定・承認済み・公開済み・打ち切り)
 * - danger:    棄権・リタイア・中止
 */
export type StatusTone = 'upcoming' | 'waiting' | 'attention' | 'live' | 'done' | 'danger';

const TONES: Record<string, StatusTone> = {
	// 対戦
	scheduled: 'upcoming',
	lineup_pending: 'waiting',
	lineup_submitted: 'attention',
	playing: 'live',
	finished: 'attention',
	confirmed: 'done',
	cancelled: 'danger',
	// 試合・種目
	not_ready: 'upcoming',
	ready: 'waiting',
	called: 'waiting',
	warmup: 'live',
	interval: 'live',
	suspended: 'attention',
	forfeited: 'danger',
	retired: 'danger',
	skipped: 'done',
	// オーダー提出
	draft: 'upcoming',
	submitted: 'waiting',
	locked: 'done',
	revealed: 'done'
};

export function statusTone(status: string | null | undefined): StatusTone {
	return TONES[status ?? ''] ?? 'upcoming';
}

/** Badge に渡す見た目。進行中だけ塗りつぶして、確定(灰色)と見分けられるようにする */
export function statusBadgeProps(status: string | null | undefined): {
	tone: 'neutral' | 'info' | 'warning' | 'success' | 'danger';
	variant: 'subtle' | 'solid' | 'outline';
} {
	switch (statusTone(status)) {
		case 'upcoming':
			return { tone: 'neutral', variant: 'outline' };
		case 'waiting':
			return { tone: 'info', variant: 'subtle' };
		case 'attention':
			return { tone: 'warning', variant: 'subtle' };
		case 'live':
			return { tone: 'success', variant: 'solid' };
		case 'done':
			return { tone: 'neutral', variant: 'subtle' };
		case 'danger':
			return { tone: 'danger', variant: 'subtle' };
	}
}

const TEXT: Record<StatusTone, string> = {
	upcoming: 'text-muted',
	waiting: 'text-info',
	attention: 'text-warning',
	live: 'font-normal text-success',
	done: 'text-muted-foreground',
	danger: 'text-danger'
};

/** 表の中など、バッジにしない状態の文字の色 */
export function statusTextClass(status: string | null | undefined): string {
	return TEXT[statusTone(status)];
}

const DOT: Record<StatusTone, string> = {
	upcoming: 'ring-1 ring-zinc-400 ring-inset',
	waiting: 'bg-info-solid',
	attention: 'bg-warning-solid',
	live: 'motion-safe:animate-pulse bg-success-solid',
	done: 'bg-zinc-300',
	danger: 'bg-danger-border'
};

/** 一覧の行頭の小さな丸の色。まだ先のものは中を塗らない */
export function statusDotClass(status: string | null | undefined): string {
	return DOT[statusTone(status)];
}

/** リーグの見分け。コートの A 側・B 側と同じ色(A と B の見分けは一組の色だけにする) */
export function groupBadgeTone(groupCode: string | null): 'courtA' | 'courtB' | 'neutral' {
	if (groupCode === 'A') return 'courtA';
	if (groupCode === 'B') return 'courtB';
	return 'neutral';
}
