import { bindings, defineConfig, exports, triggers } from 'cf/config';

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
		// 緊急パケットは、アプリが節目に知らせてきたときに作る(src/scheduler.ts)。cron は、知らせが
		// 届かなかったときの見回りだけで、前回から変わっていなければ D1 をほとんど読まない。
		// 以前の2分ごとの定期生成は、終わった大会でも D1 の無料枠(1日500万行)を使い切った
		triggers: [triggers.scheduled({ schedule: '*/30 * * * *' })],
		exports: {
			BackupScheduler: exports.durableObject({ storage: 'sqlite' })
		},
		env: {
			DB: bindings.d1({ name: 'todai-league', id: 'ca60f5c9-9b5d-4b15-ae15-cbd70c7fee3e' }),
			BACKUP_BUCKET: bindings.r2({ name: 'todai-league-backups' }),
			BROWSER: bindings.browser()
		}
	}
});
