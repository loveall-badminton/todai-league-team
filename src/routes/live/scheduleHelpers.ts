export function groupTiesByPhase<T extends { phase: string }>(
	ties: T[]
): { phase: string; ties: T[] }[] {
	return ties.reduce<{ phase: string; ties: T[] }[]>((acc, tie) => {
		const group = acc.find((g) => g.phase === tie.phase);
		if (group) group.ties.push(tie);
		else acc.push({ phase: tie.phase, ties: [tie] });
		return acc;
	}, []);
}
