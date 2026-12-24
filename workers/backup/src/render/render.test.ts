import { describe, expect, it } from 'vitest';
import { fixtureState } from './fixture';
import { renderScoresCsv } from './csv';
import { renderEmergencyHtml } from './html';
import { renderEmergencyMarkdown } from './markdown';
import { renderEventLogNdjson } from './ndjson';
import { buildEmergencyView, toSafeTimestamp } from './view';

describe('renderEmergencyHtml escaping', () => {
	it('名前に含まれる HTML はそのまま文字として出す', () => {
		const state = fixtureState();
		state.tournamentName = '<script>alert(1)</script>';
		state.teams[0].name = 'A&B "大学"';
		const html = renderEmergencyHtml(buildEmergencyView(state));
		expect(html).not.toContain('<script>');
		expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
	});
});

describe('toSafeTimestamp', () => {
	it('JSTのパス安全なタイムスタンプに変換する', () => {
		expect(toSafeTimestamp('2026-07-02T04:05:00.000Z')).toBe('2026-07-02T13-05-00+09-00');
	});
});

describe('buildEmergencyView', () => {
	it('コート・団体戦・未実施試合を集計する', () => {
		const view = buildEmergencyView(fixtureState());

		expect(view.courts).toHaveLength(2);
		expect(view.courts[0].current?.match.id).toBe('match-2');
		expect(view.courts[1].current).toBeNull();

		expect(view.activeMatches.map((m) => m.match.id)).toEqual(['match-2']);
		expect(view.pendingMatches.map((m) => m.match.id)).toEqual(['match-3']);
		expect(view.finishedMatches.map((m) => m.match.id)).toEqual(['match-1']);

		const tie = view.ties[0];
		expect(tie.rubberCells[0]).toContain('○A大学'); // WD1
		expect(tie.rubberCells[1]).toContain('進行中'); // XD1
		expect(tie.rubberCells[2]).toBe('未実施'); // MD3
		expect(tie.resultLabel).toContain('1-0');

		// match_snapshots からゲームスコアを復元する
		expect(view.courts[0].current?.gamesLabel).toBe('21-18, 11-9');
	});

	it('オーダーを tie × side ごとに集計する', () => {
		const view = buildEmergencyView(fixtureState());
		expect(view.lineups).toHaveLength(2);
		expect(view.lineups[0].teamName).toBe('A大学');
		expect(view.lineups[0].statusLabel).toBe('公開済');
		expect(view.lineups[0].pairCells).toEqual(['A1・A2', 'A1・A2', 'A3・A4', '-', '-']);
		expect(view.lineups[1].teamName).toBe('B大学');
		expect(view.lineups[1].statusLabel).toBe('提出済');
	});

	it('オーダー提出済みかつ未終了の試合だけ紙スコアシート対象にする', () => {
		const view = buildEmergencyView(fixtureState());

		expect(view.scoresheets).toHaveLength(2);
		expect(view.scoresheets.map((sheet) => sheet.rubberCode)).toEqual(['XD1', 'MD3']);
		expect(view.scoresheets[0].namesA).toEqual(['A1', 'A2']);
		expect(view.scoresheets[1].namesB).toEqual(['B3', 'B4']);
	});
});

describe('renderEmergencyHtml', () => {
	it('必須セクションと紙スコアシートを含む', () => {
		const html = renderEmergencyHtml(buildEmergencyView(fixtureState()));

		expect(html).toContain('緊急運営継続パケット');
		expect(html).toContain('東京大学リーグ 2026');
		expect(html).toContain('障害時の運営手順');
		expect(html).toContain('コート別進行状況');
		expect(html).toContain('団体戦別勝敗状況');
		expect(html).toContain('未実施試合');
		expect(html).toContain('オーダー表');
		expect(html).toContain('A1・A2');
		expect(html).toContain('復旧後の再入力手順');
		expect(html).toContain('バドミントン・ダブルス用スコアシート');
		expect(html).toContain('試合番号');
		expect(html).toContain('主審署名');
		expect(html).toContain('結果確認');
		expect(html).toContain('第1ゲーム');
		expect(html).toContain('A3');
		expect(html).toContain('B4');
		expect(html).toContain('sheet-grid');
		expect(html).toContain('service-over');
		expect(html).toContain('A1/A2 vs B1/B2');
		expect(html).toContain('@page');
		expect(html.startsWith('<!doctype html>')).toBe(true);
		// 手順は emergency.html と emergency.md で同じものを載せる
		expect(html).toContain('「紙の結果を入力」を押す');
	});
});

describe('renderEmergencyMarkdown', () => {
	it('進行状況と手順を含む', () => {
		const md = renderEmergencyMarkdown(buildEmergencyView(fixtureState()));
		expect(md).toContain('# 緊急運営継続パケット');
		expect(md).toContain('最終イベント番号: 1842');
		expect(md).toContain('| WD1 | XD1 | MD3 | MD2 | MD1 |');
		expect(md).toContain('## 障害時の運営手順');
		expect(md).toContain('## オーダー表');
		expect(md).toContain('## 復旧後の再入力手順');
		expect(md).toContain('B1・B2');
	});
});

describe('renderScoresCsv', () => {
	it('BOM付きで試合ごとの行を出力する', () => {
		const csv = renderScoresCsv(buildEmergencyView(fixtureState()));
		expect(csv.charCodeAt(0)).toBe(0xfeff);
		const lines = csv.trimEnd().split('\r\n');
		expect(lines[0]).toContain('tie_id,tie_name,match_id');
		expect(lines).toHaveLength(1 + 3);
		const xd1 = lines.find((l) => l.includes('match-2'))!;
		expect(xd1).toContain('21-18');
		expect(xd1).toContain('A1/A2');
	});
});

describe('renderEventLogNdjson', () => {
	it('1行1イベントのNDJSONを出力する', () => {
		const ndjson = renderEventLogNdjson(fixtureState().recentEvents);
		const rows = ndjson
			.trimEnd()
			.split('\n')
			.map((l) => JSON.parse(l));
		expect(rows).toHaveLength(1);
		expect(rows[0]).toMatchObject({ id: 1842, type: 'rally_won', matchId: 'match-2' });
	});
});
