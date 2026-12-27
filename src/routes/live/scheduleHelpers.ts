import { PHASE_DISPLAY_ORDER } from '#lib/domain/tokyoLeague.ts';

function phaseRank(phase: string): number {
	const index = (PHASE_DISPLAY_ORDER as readonly string[]).indexOf(phase);
	return index === -1 ? PHASE_DISPLAY_ORDER.length : index;
}

/**
 * 対戦を段階ごとにまとめる。段階は大会の流れの順(PHASE_DISPLAY_ORDER)、
 * 段階の中の対戦は渡された順のまま
 */
export function groupTiesByPhase<T extends { phase: string }>(
	ties: T[]
): { phase: string; ties: T[] }[] {
	const groups = ties.reduce<{ phase: string; ties: T[] }[]>((acc, tie) => {
		const group = acc.find((g) => g.phase === tie.phase);
		if (group) group.ties.push(tie);
		else acc.push({ phase: tie.phase, ties: [tie] });
		return acc;
	}, []);
	return groups.toSorted((a, b) => phaseRank(a.phase) - phaseRank(b.phase));
}
