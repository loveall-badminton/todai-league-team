import { bindings, defineConfig, triggers } from 'cf/config';

// メインアプリ (todai-league) とは独立した BCP 用 Worker。
// メインアプリや管理画面が落ちてもバックアップ生成・配信を継続するため、
// 同居させずに別デプロイとする。本番の大会用だけで、staging はない。
//
// secrets (cf workers secrets update <名前> --worker todai-league-backup):
//   BACKUP_SECRET  — POST /backup-now 用 Bearer トークン
//   DOWNLOAD_TOKEN — ダウンロードURL用の長いランダムトークン
// vars (任意):
//   TOURNAMENT_ID — 対象大会を固定する場合に指定。未指定なら running > published の大会を自動選択
export default defineConfig({
	worker: {
		name: 'todai-league-backup',
		entrypoint: 'src/index.ts',
		compatibilityDate: '2026-06-03',
		compatibilityFlags: ['nodejs_compat'],
		workersDev: true,
		observability: { logs: { enabled: true } },
		triggers: [
			// 2分ごと: HTML / MD / JSON / CSV / NDJSON
			triggers.scheduled({ schedule: '*/2 * * * *' }),
			// 30分ごと: 上記 + PDF (Browser Run のブラウザ時間を消費するため別スケジュール。
			// Free プランは 10分/日 の上限があるため長めの間隔にしている)
			triggers.scheduled({ schedule: '*/30 * * * *' })
		],
		env: {
			DB: bindings.d1({ name: 'todai-league', id: 'ca60f5c9-9b5d-4b15-ae15-cbd70c7fee3e' }),
			BACKUP_BUCKET: bindings.r2({ name: 'todai-league-backups' }),
			BROWSER: bindings.browser()
		}
	}
});
