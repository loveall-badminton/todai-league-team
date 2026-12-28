import { test, expect, type Page } from './support/fixtures';
import { importTeams, teamLink } from './support/league';
import { choose, expectToast } from './support/ui';

/** チーム画面の選手の行。押すと編集フォームが開く */
function playerRow(page: Page, name: string) {
	return page.getByRole('button').filter({ hasText: name }).first();
}

/** 開いている選手の編集フォーム */
function playerEditForm(page: Page) {
	return page.locator('form').filter({ has: page.getByRole('button', { name: 'キャンセル' }) });
}

test.describe.serial('extended team management', () => {
	const TS = Date.now();
	const TEAM = `E2E-Ext-${TS}`;
	const PLAYER = `E2E-PEdit-${TS}`;
	const UPDATED_PLAYER = `${PLAYER}-改`;
	let teamUrl: string;

	test('setup: a team with one player', async ({ page }) => {
		const ids = await importTeams(page, [
			{ name: TEAM, players: [{ name: PLAYER, gender: 'unknown' }] }
		]);
		teamUrl = `/teams/${ids.get(TEAM)}`;
	});

	test('edits a player name', async ({ page }) => {
		await page.goto(teamUrl);
		await playerRow(page, PLAYER).click();
		await playerEditForm(page).getByRole('textbox', { name: '氏名' }).fill(UPDATED_PLAYER);
		await playerEditForm(page).getByRole('button', { name: '保存' }).click();
		await expect(playerEditForm(page)).toHaveCount(0);

		await page.reload();
		await expect(playerRow(page, UPDATED_PLAYER)).toBeVisible();
	});

	test('marks a player as unavailable', async ({ page }) => {
		await page.goto(teamUrl);
		await expect(playerRow(page, UPDATED_PLAYER)).toContainText('出場可');
		await playerRow(page, UPDATED_PLAYER).click();
		await choose(playerEditForm(page).getByRole('combobox', { name: '状態' }), '不可');
		await playerEditForm(page).getByRole('button', { name: '保存' }).click();
		await expect(playerEditForm(page)).toHaveCount(0);

		await page.reload();
		await expect(playerRow(page, UPDATED_PLAYER)).toContainText('不可');
	});

	test('deletes a player', async ({ page }) => {
		await page.goto(teamUrl);
		await playerRow(page, UPDATED_PLAYER).click();
		await page.getByRole('button', { name: '選手を削除', exact: true }).click();
		await page.getByRole('button', { name: '削除する' }).click();
		// 削除が終わって一覧が読み直されるまで待つ。名前は編集欄の中にあり、getByText では
		// 削除の前から見つからないので、削除が済んだ合図にならない
		await expect(page.getByText('選手はまだ登録されていません')).toBeVisible();

		await page.reload();
		await expect(page.getByText(UPDATED_PLAYER)).toHaveCount(0);
	});
});

test.describe.serial('team status and group changes', () => {
	const TEAM = `E2E-StatusGrp-${Date.now()}`;
	let teamUrl: string;

	/** チーム情報のフォームで選び直して保存し、再読み込みしても残っていることを確かめる */
	async function saveTeamSelect(page: Page, label: string, option: string) {
		await page.goto(teamUrl);
		const form = page.locator('form').filter({ hasText: 'チーム名' });
		await choose(form.getByRole('combobox', { name: label }), option);
		await form.getByRole('button', { name: '保存' }).click();
		await expectToast(page, 'チームを更新しました');

		await page.reload();
		await expect(
			page.locator('form').filter({ hasText: 'チーム名' }).getByRole('combobox', { name: label })
		).toContainText(option);
	}

	test('setup: a team', async ({ page }) => {
		const ids = await importTeams(page, [
			{ name: TEAM, players: [{ name: `${TEAM}-P`, gender: 'unknown' }] }
		]);
		teamUrl = `/teams/${ids.get(TEAM)}`;
	});

	test('changes the team status to withdrawn and back', async ({ page }) => {
		await saveTeamSelect(page, '状態', '棄権');
		await saveTeamSelect(page, '状態', '出場');
	});

	test('assigns the team to group A, then group B', async ({ page }) => {
		await saveTeamSelect(page, 'リーグ', 'Aリーグ');
		await saveTeamSelect(page, 'リーグ', 'Bリーグ');
	});
});

test('imports players from a CSV file', async ({ page }) => {
	const TS = Date.now();
	const team = `E2E-CSV-${TS}`;
	// 列: チーム名, 略称, リーグ, 選手名, 性別。まだないチームは作られる
	const csv = `チーム名,略称,リーグ,選手名,性別\n${team},,,E2E-CSV-P1-${TS},男性\n${team},,,E2E-CSV-P2-${TS},`;

	await page.goto('/teams');
	await page.locator('input[type="file"][accept=".csv"]').setInputFiles({
		name: 'players.csv',
		mimeType: 'text/csv',
		buffer: Buffer.from(csv)
	});
	await expectToast(page, `2名の選手を追加しました（新規作成チーム: ${team}）`);

	await teamLink(page, team).click();
	await expect(page.getByText(`E2E-CSV-P1-${TS}`)).toBeVisible();
	await expect(page.getByText(`E2E-CSV-P2-${TS}`)).toBeVisible();
});
