import { expect, type Page } from '@playwright/test';
import { choose, expectToast } from './ui';

// 対戦の準備(チーム・選手・対戦・オーダー)を画面から行う操作。
// 準備そのものを確かめる spec 以外は、これを使って本題から始める。

export type Gender = 'male' | 'female' | 'unknown';
export type PlayerSpec = { name: string; gender: Gender };
export type TeamSpec = { name: string; players: PlayerSpec[] };

/** 種目の表示名。オーダー入力画面と対戦画面に、この順で並ぶ */
export const RUBBER_LABELS = [
	'女子ダブルス',
	'ミックスダブルス',
	'男子ダブルス3',
	'男子ダブルス2',
	'男子ダブルス1'
] as const;

const GENDER_LABELS: Record<Gender, string> = { male: '男性', female: '女性', unknown: '未設定' };

function csvField(value: string) {
	return `"${value.replaceAll('"', '""')}"`;
}

/**
 * 1 チーム 10 人(女子 3 人・男子 7 人)の選手を作る。
 * lineupFor と組み合わせると、どの種目にも出られるオーダーになる。
 */
export function makeTeam(name: string, playerPrefix: string): TeamSpec {
	const players: PlayerSpec[] = [];
	for (let i = 1; i <= 3; i++) players.push({ name: `${playerPrefix}-F${i}`, gender: 'female' });
	for (let i = 1; i <= 7; i++) players.push({ name: `${playerPrefix}-M${i}`, gender: 'male' });
	return { name, players };
}

/** makeTeam の選手で組む 5 種目のオーダー(RUBBER_LABELS の順) */
export function lineupFor(team: TeamSpec): [string, string][] {
	const p = team.players.map((player) => player.name);
	return [
		[p[0], p[1]],
		[p[2], p[3]],
		[p[4], p[5]],
		[p[6], p[7]],
		[p[8], p[9]]
	];
}

/**
 * チーム一覧画面の CSV 取り込みで、チームと選手をまとめて作る。
 * 返り値はチーム名からチーム ID への対応。
 */
export async function importTeams(page: Page, teams: TeamSpec[]): Promise<Map<string, string>> {
	const rows = teams.flatMap((team) =>
		team.players.map((player) =>
			[team.name, '', '', player.name, GENDER_LABELS[player.gender]].map(csvField).join(',')
		)
	);
	const csv = ['チーム名,略称,リーグ,選手名,性別', ...rows].join('\n');

	await page.goto('/teams');
	await page.locator('input[type="file"][accept=".csv"]').setInputFiles({
		name: 'teams.csv',
		mimeType: 'text/csv',
		buffer: Buffer.from(csv)
	});
	await expectToast(page, `${rows.length}名の選手を追加しました`);

	const ids = new Map<string, string>();
	for (const team of teams) {
		const link = teamLink(page, team.name);
		await expect(link).toBeVisible();
		const href = (await link.getAttribute('href')) ?? '';
		ids.set(team.name, href.split('/').pop()!);
	}
	return ids;
}

/** チーム一覧のチームの行(リンク)。名前のほかにリーグや人数も含む */
export function teamLink(page: Page, name: string) {
	return page.getByRole('link').filter({ has: page.getByText(name, { exact: true }) });
}

/** チーム一覧の「+ 追加」からチームを作り、チーム ID を返す(group は 'Aリーグ' など) */
export async function createTeam(page: Page, name: string, group?: 'Aリーグ' | 'Bリーグ') {
	await page.goto('/teams');
	await page.getByRole('button', { name: '+ 追加' }).click();
	const form = page
		.locator('form')
		.filter({ has: page.getByRole('textbox', { name: 'チーム名' }) });
	await form.getByRole('textbox', { name: 'チーム名' }).fill(name);
	if (group) await choose(form.getByRole('combobox', { name: 'リーグ' }), group);
	await form.getByRole('button', { name: '追加', exact: true }).click();
	await page.waitForURL(/\/teams\/[^/]+$/);
	await expect(page.getByRole('heading', { level: 1 })).toContainText(name);
	return new URL(page.url()).pathname.split('/').pop()!;
}

/** 対戦一覧の「新規作成」から対戦を作り、対戦 ID を返す(チームは省くと未定のまま) */
export async function createTie(
	page: Page,
	{ code, teamA, teamB }: { code: string; teamA?: string; teamB?: string }
): Promise<string> {
	await page.goto('/ties');
	await page.getByRole('button', { name: '新規作成' }).click();
	const dialog = page.getByRole('dialog', { name: '対戦を作成' });
	await dialog.getByRole('textbox', { name: 'コード' }).fill(code);
	if (teamA) await choose(dialog.getByRole('combobox', { name: 'A側チーム' }), teamA);
	if (teamB) await choose(dialog.getByRole('combobox', { name: 'B側チーム' }), teamB);
	await dialog.getByRole('button', { name: '作成', exact: true }).click();
	await page.waitForURL(/\/ties\/[^/]+$/);
	await expect(page.getByRole('heading', { level: 1 })).toContainText(code);
	return new URL(page.url()).pathname.split('/').pop()!;
}

/** 対戦一覧から、2 チームの対戦の ID を探す(総当たり生成で作った対戦など) */
export async function findTieId(page: Page, teamX: string, teamY: string): Promise<string> {
	await page.goto('/ties');
	const detail = page
		.locator('div')
		.filter({ hasText: teamX })
		.filter({ hasText: teamY })
		.filter({ has: page.getByRole('link', { name: '詳細', exact: true }) })
		.last()
		.getByRole('link', { name: '詳細', exact: true });
	const href = (await detail.getAttribute('href')) ?? '';
	return href.split('/').pop()!;
}

/** 2 チームのオーダーを提出・承認して対戦を始め、5 種目の審判画面の URL を返す */
export async function startTieWithLineups(
	page: Page,
	tieId: string,
	teams: { team: TeamSpec; teamId: string }[]
) {
	for (const { team, teamId } of teams) {
		await submitLineup(page, { tieId, teamId, pairs: lineupFor(team) });
	}
	await approveLineups(page, tieId);
	return startTie(page, tieId);
}

/** オーダー入力画面で 5 種目の選手を選び、提出する(pairs は RUBBER_LABELS の順) */
export async function submitLineup(
	page: Page,
	{ tieId, teamId, pairs }: { tieId: string; teamId: string; pairs: [string, string][] }
) {
	await page.goto(`/ties/${tieId}/lineups/${teamId}`);
	await fillLineup(page, pairs);
	await page.getByRole('button', { name: '提出する' }).click();
	await expectToast(page, 'オーダーを提出しました');
}

/** オーダー入力画面で、種目ごとに 2 人を選ぶ(提出はしない) */
export async function fillLineup(page: Page, pairs: [string, string][]) {
	for (const [index, [first, second]] of pairs.entries()) {
		const rubber = lineupRubber(page, RUBBER_LABELS[index]);
		await choose(rubber.getByRole('combobox').nth(0), first);
		await choose(rubber.getByRole('combobox').nth(1), second);
	}
}

/** オーダー入力画面の 1 種目の欄 */
export function lineupRubber(page: Page, label: string) {
	return page
		.locator('form > div')
		.filter({ has: page.getByText(label, { exact: true }) })
		.first();
}

/** 対戦画面で、提出済みのオーダーをすべて承認する */
export async function approveLineups(page: Page, tieId: string, expected = 2) {
	await page.goto(`/ties/${tieId}`);
	const approve = page.getByRole('button', { name: '承認する' });
	await expect(approve).toHaveCount(expected);
	for (let remaining = expected; remaining > 0; remaining--) {
		await approve.first().click();
		await expect(approve).toHaveCount(remaining - 1);
	}
}

/** 対戦を開始し、5 種目の審判画面の URL を返す */
export async function startTie(page: Page, tieId: string): Promise<string[]> {
	await page.goto(`/ties/${tieId}`);
	await page.getByRole('button', { name: '対戦を開始' }).click();
	const scoreLinks = page.getByRole('link', { name: 'スコア入力' });
	await expect(scoreLinks).toHaveCount(5);
	return scoreLinks.evaluateAll((links) => links.map((link) => (link as HTMLAnchorElement).href));
}

/**
 * 2 チームを作り、オーダーを提出・承認して対戦を始める。
 * 審判画面から始める spec の準備。
 */
export async function setUpStartedTie(
	page: Page,
	{ code, teamA, teamB }: { code: string; teamA: TeamSpec; teamB: TeamSpec }
) {
	const teamIds = await importTeams(page, [teamA, teamB]);
	const tieId = await createTie(page, { code, teamA: teamA.name, teamB: teamB.name });
	const matchUrls = await startTieWithLineups(
		page,
		tieId,
		[teamA, teamB].map((team) => ({ team, teamId: teamIds.get(team.name)! }))
	);
	return { tieId, teamIds, matchUrls };
}

/** 対戦画面の「状態」の表示 */
export function tieStatus(page: Page) {
	return page.locator('dt').filter({ hasText: '状態' }).locator('..').locator('dd');
}

/** 対戦画面の種目の行 */
export function rubberRow(page: Page, label: string) {
	return page.locator('tr').filter({ hasText: label });
}
