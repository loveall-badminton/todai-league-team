# todai-league-backup Worker

大会運営システムの **緊急バックアップ・紙運用継続機能** を担う Worker である(BCP.md 参照)。
メインアプリとは独立して動作し、D1 から大会状態を取得して緊急運営継続パケットを R2 に定期的に保存・配信する。

## 生成物

R2 バケット `todai-league-backups` に次の構成でファイルを保存する。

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

`lastEventId` は score_events の rowid の最大値(大会全体の通し番号)で、パケットがどこまでの記録を含むかを示す目印である。紙で続けた試合は、復旧後に対戦画面の「紙の結果を入力」で勝敗とゲームスコアを入力する。1点ごとの経過は入力しない。

## いつ作るか

変更があったときだけパケットを生成する(`src/scheduler.ts` の Durable Object `BackupScheduler`)。

- アプリが節目ごとに `POST /backup-request` で通知する(`src/lib/server/realtime/liveChanges.ts`)。対象となる節目は、試合のゲームの区切りと終了、対戦の開始・確定・打ち切り、オーダーの提出、日程の変更、決勝の生成などである。通知を受けると2分後に1回だけ生成し、その間に届いた通知は1回にまとめる。試合中の1点ごとには生成しない。
- 通知が届かなかった場合に備え、cron(`*/30 * * * *`)が定期的に変更を確認する。負荷の小さい目印として score_events の rowid の最大値と、対戦・試合・オーダー・チームの更新時刻を調べ、前回から変わっていれば生成する。
- 大会のない日は D1 をほとんど読まない。以前は2分ごとに大会全体を読み直していたため、終了した大会でも D1 の無料枠(1日500万行)を使い切った(2026-12-24)。1回の生成で読むのは数千行にとどまり、score_events の読み取り方は `src/lib/server/backup/backupSnapshot.cf.test.ts` で確認している。
- PDF は管理画面の「今すぐ緊急パケット生成」(`POST /backup-now`)を実行したときだけ生成する。自動生成では作らず、HTML より古い内容を印刷しないよう、古い PDF は `latest/` から削除する。印刷は HTML から行う。
- R2 の履歴(`snapshots/`)は直近100回分だけ残す。手元の控えは本部PCに保存する(下の「本部PC」を参照)。

アプリの `BACKUP_WORKER_URL` と `BACKUP_SECRET` が未設定の環境(staging やローカル環境)では通知を送らない。

## コードの構成

- `src/snapshot.ts` — D1 からの読み出しを担当する。アプリと同じ Drizzle スキーマ(`src/lib/server/db/schema.ts`)を使うため、列名や型が変わると `pnpm backup:check` で型エラーになる。
- `src/render/view.ts` — 読み出した行を、パケットに載せる形(表の行やスコアシート)に組み立てる。
- `src/render/page/` — emergency.html の部品(hono/jsx)を置く。値は JSX が自動でエスケープする。スコアシートの得点欄の中身は `src/render/scoresheetBlocks.ts` で生成する。
- `src/render/steps.ts` — 障害時と復旧後の手順を定義し、emergency.html と emergency.md の両方に載せる。
- `src/render/markdown.ts` / `csv.ts` / `ndjson.ts` — その他の出力形式を担当する。

## エンドポイント

| Method | Path                             | 認証                                    | 用途                                                                                                                         |
| ------ | -------------------------------- | --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| POST   | `/backup-request`                | `Authorization: Bearer <BACKUP_SECRET>` | 再生成の依頼(2分後にまとめて生成)                                                                                            |
| POST   | `/backup-now`                    | `Authorization: Bearer <BACKUP_SECRET>` | 今すぐ緊急パケット生成(PDF を含む)                                                                                           |
| GET    | `/emergency.html` ほか各ファイル | `?token=<DOWNLOAD_TOKEN>`               | 最新版の取得(`&snapshot=<ts>` を付けると履歴版を取得)。`If-None-Match` に前回の ETag を指定すると、変更がなければ 304 を返す |
| GET    | `/snapshots`                     | `?token=<DOWNLOAD_TOKEN>`               | 生成履歴の一覧                                                                                                               |

R2 バケットは非公開(private)のまま運用し、`state.json` や `event-log.ndjson` を含むすべてのファイルをトークン必須で配信する。トークンは絶対にコミットしない。

## セットアップ

設定ファイルは `workers/backup/cloudflare.config.ts`(cf CLI 用)である。R2 バケット `todai-league-backups` がない場合は、初回のデプロイ時に作成される。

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

Secrets は設定ファイルに書いていないため、デプロイしても消えない。
同じ値をメインアプリ側にも設定するので、パスワードマネージャーなどに控えておく。

対象となる大会は、tournaments の中から `running` > `published` の優先順で自動選択する。
大会を固定したい場合は、`cloudflare.config.ts` の `env` に `TOURNAMENT_ID: bindings.text('<大会ID>')` を追加する。

## メインアプリ側の設定

管理画面(`/settings/backup`)用に、メインアプリの環境変数を設定する(ローカル環境は `.dev.vars`、Worker はダッシュボードの Secrets)。

```txt
BACKUP_WORKER_URL=https://todai-league-backup.<subdomain>.workers.dev
BACKUP_SECRET=<backup worker と同じ値>
BACKUP_DOWNLOAD_TOKEN=<DOWNLOAD_TOKEN と同じ値>
```

メインアプリから backup Worker へは Service Binding を使わず、`BACKUP_WORKER_URL` の公開エンドポイントとトークンで接続する。

## 本部PC

R2 も同じアカウントにあるため、Cloudflare やアプリが停止したときに頼れるのは本部PCの控えだけである。
`scripts/fetch-backup.sh` は `manifest.json` を `If-None-Match` 付きで取得し、内容が変わっていたときだけ全ファイルを `~/tournament-backup/history/<生成時刻>/` に保存して `~/tournament-backup/latest/` を差し替える。履歴は新しい方から200個まで残す。変更がなければ 304 が返るだけなので、1分ごとに実行してよい。macOS では `scripts/fetch-backup.plist`(launchd)で自動実行する。
