export interface LineupItem {
	rubberCode: string;
	player1Id: string | null;
	player2Id: string | null;
}

export function filteredPlayers<P extends { gender: string }>(
	discipline: string,
	order: 1 | 2,
	players: P[]
): P[] {
	return players.filter((p) => {
		if (p.gender === 'unknown') return true;
		if (discipline === 'WD') return p.gender === 'female';
		if (discipline === 'MD') return p.gender === 'male';
		if (discipline === 'XD') return order === 1 ? p.gender === 'female' : p.gender === 'male';
		return true;
	});
}

export function slotLabel(discipline: string, order: 1 | 2): string {
	if (discipline === 'XD') return order === 1 ? '女性' : '男性';
	return `${order}人目`;
}

export function savedPlayerValue(rubberCode: string, order: 1 | 2, items: LineupItem[]): string {
	const item = items.find((i) => i.rubberCode === rubberCode);
	return order === 1 ? (item?.player1Id ?? '') : (item?.player2Id ?? '');
}
