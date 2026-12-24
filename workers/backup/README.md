# todai-league-backup Worker

大会運営システムの **緊急バックアップ・紙運用継続機能** (BCP.md 参照)。
メインアプリとは独立した Worker として動作し、D1 から大会状態を取得して
緊急運営継続パケットを R2 に定期保存・配信する。

## 生成物

R2 bucket `todai-league-backups`:

```txt
backups/
  current-tournament.txt        # download 用の大会IDポインタ (D1 障害時にも解決可能)
  <tournamentId>/
    latest/                     # 緊急時に直接参照する最新版 (常に上書き)
      emergency.html            # 最重要。ブラウザで開いてそのまま A4 印刷できる
      emergency.pdf             # 補助。生成失敗しても他ファイルは成功扱い
      emergency.md
      state.json                # 復旧用フルスナップショット
      event-log.ndjson          # 直近500イベント。lastEventId 以降を紙で継続する
      scores.csv                # Excel / Numbers / Google Sheets 用 (BOM付きUTF-8)
      manifest.json
    snapshots/<JSTタイムスタンプ>/  # 監査・復元用の時系列履歴
```

`lastEventId` は score_events の rowid の最大値(大会全体の通し番号)。パケットがどこまでの記録を
含むかの目印。紙で続けた試合は、復旧後に対戦画面の「紙の結果を入力」で勝敗とゲームスコアを入れる
(1点ごとの経過は入れない)。

## いつ作るか

何かが変わったときだけ作る(`src/scheduler.ts` の Durable Object `BackupScheduler`)。

- アプリが節目(試合のゲームの区切りと終了、対戦の開始・確定・打ち切り、オーダーの提出、日程の変更、
  決勝の生成など。`src/lib/server/realtime/liveChanges.ts`)に `POST /backup-request` で知らせる。
  知らせが来たら2分後に1回だけ作り、その間の知らせはまとめる。試合中の1点ごとには作らない。
- 知らせが届かなかったときの見回りとして、cron(`*/30 * * * *`)が安い目印(score_events の
  rowid の最大値と、対戦・試合・オーダー・チームの更新時刻)を見て、前回から変わっていれば作る。
- 大会のない日はほとんど D1 を読まない。以前は2分ごとに大会全体を読み直していて、終わった大会でも
  D1 の無料枠(1日500万行)を使い切った(2026-12-24)。1回の生成で読むのは数千行
  (`src/lib/server/backup/backupSnapshot.cf.test.ts` が score_events の読み方を確かめている)。
- PDF は管理画面の「今すぐ緊急パケット生成」(`POST /backup-now`)のときだけ作る。自動の生成では
  作らず、古い PDF は `latest/` から消す(HTML より古い内容を印刷しないため)。印刷は HTML から行う。
- R2 の履歴(`snapshots/`)は直近100回分だけ残す。手元の控えは本部PCが持つ(下の「本部PC」)。

アプリの `BACKUP_WORKER_URL` と `BACKUP_SECRET` が未設定の環境(staging、手元)では知らせない。

## コードの構成

- `src/snapshot.ts` — D1 からの読み出し。アプリと同じ Drizzle スキーマ(`src/lib/server/db/schema.ts`)で
  読むので、列の名前や型が変わると `pnpm backup:check` が型エラーで知らせる。
- `src/render/view.ts` — 読んだ行を、パケットに載せる形(表の行、スコアシート)に組み立てる。
- `src/render/page/` — emergency.html の部品(hono/jsx)。値は JSX が自動でエスケープする。
  `src/render/scoresheetBlocks.ts` がスコアシートの得点欄の中身を作る。
- `src/render/steps.ts` — 障害時と復旧後の手順。emergency.html と emergency.md の両方に載せる。
- `src/render/markdown.ts` / `csv.ts` / `ndjson.ts` — ほかの形式。

## エンドポイント

| Method | Path                             | 認証                                    | 用途                                                                                                      |
| ------ | -------------------------------- | --------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| POST   | `/backup-request`                | `Authorization: Bearer <BACKUP_SECRET>` | 作り直しの依頼 (2分後にまとめて生成)                                                                      |
| POST   | `/backup-now`                    | `Authorization: Bearer <BACKUP_SECRET>` | 今すぐ緊急パケット生成 (PDF込み)                                                                          |
| GET    | `/emergency.html` ほか各ファイル | `?token=<DOWNLOAD_TOKEN>`               | 最新版の取得。`&snapshot=<ts>` で履歴版。`If-None-Match` に前回の ETag を付けると、変わっていなければ 304 |
| GET    | `/snapshots`                     | `?token=<DOWNLOAD_TOKEN>`               | 生成履歴の一覧                                                                                            |

R2 bucket は private のまま。`state.json` / `event-log.ndjson` を含め、
すべてトークン必須で配信する。トークンは絶対にコミットしないこと。

## セットアップ

設定は `workers/backup/cloudflare.config.ts` (cf CLI)。R2 bucket `todai-league-backups` は、
なければ初回のデプロイで作られる。

```bash
# デプロイ / 開発
pnpm backup:deploy
pnpm backup:dev      # ローカル (port 4174)
pnpm backup:check    # 型チェック

# secrets (初回のみ。値は標準入力から渡す。トークン生成例: openssl rand -hex 32)
read -rs BACKUP_SECRET   # 値を貼り付けて Enter (画面には出ない)
printf '%s' "$BACKUP_SECRET" | node scripts/cf.mjs workers secrets update BACKUP_SECRET --worker todai-league-backup --type secret_text
read -rs DOWNLOAD_TOKEN
printf '%s' "$DOWNLOAD_TOKEN" | node scripts/cf.mjs workers secrets update DOWNLOAD_TOKEN --worker todai-league-backup --type secret_text
```

secrets は設定ファイルに書いていないので、デプロイしても消えない。
同じ値をメインアプリ側にも設定するので、パスワードマネージャーなどに控えておく。

対象大会は `running` > `published` の tournaments から自動選択する。
固定したい場合は `cloudflare.config.ts` の `env` に `TOURNAMENT_ID: bindings.text('<大会ID>')` を足す。

## メインアプリ側の設定

管理画面 (`/settings/backup`) 用に、メインアプリの環境変数
(手元は `.dev.vars`、Worker はダッシュボードの Secrets) を設定する:

```txt
BACKUP_WORKER_URL=https://todai-league-backup.<subdomain>.workers.dev
BACKUP_SECRET=<backup worker と同じ値>
BACKUP_DOWNLOAD_TOKEN=<DOWNLOAD_TOKEN と同じ値>
```

メインアプリから backup Worker への接続は Service Binding ではなく、
`BACKUP_WORKER_URL` の公開エンドポイント + token で行う。

## 本部PC

Cloudflare やアプリが落ちたときに頼れるのは、本部PCの控えだけ(R2 も同じアカウントにある)。
`scripts/fetch-backup.sh` は `manifest.json` を `If-None-Match` 付きで取り、変わっていたときだけ
全ファイルを `~/tournament-backup/history/<生成時刻>/` に保存して、`~/tournament-backup/latest/` を
差し替える(古い版は新しい方から200個まで残す)。変わっていなければ 304 が返るだけなので、
1分ごとに動かしてよい。macOS では `scripts/fetch-backup.plist`(launchd)で自動実行する。
