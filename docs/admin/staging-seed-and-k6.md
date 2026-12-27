---
title: 開発時のテスト
description: ステージング環境へのテストデータ投入と k6 負荷テストの実行手順。
published: false
order: 10
---

## 前提条件

- Node.js 22.19 以上と pnpm がインストールされており、`pnpm exec cf auth login` が済んでいる
- ステージングアプリが `pnpm run deploy:staging` でデプロイされており、アクセスできる
- k6 がインストールされている（`brew install k6`）

## ステージング環境

| 項目    | 値                                                              |
| ------- | --------------------------------------------------------------- |
| App URL | `https://todai-league-staging.qwg2pfmvzk.workers.dev`           |
| D1 DB   | `todai-league-staging` (`2567dcc1-fb46-4269-90b5-04e5605d3c25`) |
| 設定    | `cloudflare.environments.ts` の `staging`                       |
| 管理者  | `testadmin@accounts.local` / `TestAdmin123`                     |

## シード手順

シードスクリプトは `/api/auth/sign-up/email` でアカウントを作る。誰でも閲覧用アカウントを作れてしまうため、このエンドポイントは `src/hooks.server.ts` で localhost 以外からのアクセスを塞いである。ステージングへ投入するときだけ一時的に許可し、終わったら必ずその設定を消す。

```bash
# 0. 公開サインアップを一時的に許可
echo true | node scripts/cf.mjs workers secrets update ALLOW_PUBLIC_SIGNUP --worker todai-league-staging --type secret_text

# 1. シードスクリプト実行（マイグレーションを適用し、40チーム・160選手・20対戦・100試合・オーダー・管理者を作成）
npx tsx scripts/seed-staging-data.ts --db=todai-league-staging --base-url=https://todai-league-staging.qwg2pfmvzk.workers.dev

# 2. データ投入を確認
node scripts/cf.mjs d1 query 2567dcc1-fb46-4269-90b5-04e5605d3c25 --sql "SELECT COUNT(*) FROM teams; SELECT COUNT(*) FROM ties; SELECT COUNT(*) FROM rubbers; SELECT COUNT(*) FROM matches; SELECT COUNT(*) FROM match_snapshots; SELECT COUNT(*) FROM match_service_states;"

# 3. 公開サインアップを閉じる
node scripts/cf.mjs workers secrets delete ALLOW_PUBLIC_SIGNUP --worker todai-league-staging --force
```

シード後に期待される件数は次のとおり。

| テーブル             | 件数 |
| -------------------- | ---- |
| teams                | 40   |
| team_players         | 160  |
| ties                 | 20   |
| rubbers              | 100  |
| matches              | 100  |
| match_sides          | 200  |
| match_side_players   | 400  |
| match_snapshots      | 100  |
| match_service_states | 100  |
| lineup_submissions   | 40   |
| lineup_items         | 200  |

### シードスクリプトの処理内容

1. D1マイグレーションを実行する
2. テストデータを全削除する（`DELETE FROM`）
3. 次のデータを挿入する
   - スコアリングルール、アプリ設定、トーナメント
   - 40チーム、160選手、20対戦、100試合、100rubber（matchに紐付け済み）
   - 100件のmatch_snapshots、100件のmatch_service_states（初期値null）
   - 200件のmatch_sides、400件のmatch_side_players
   - 40件のlineup_submissions、200件のlineup_items
4. サインアップAPIで管理者アカウントを作成し、SQLでロールを昇格させる
5. 各試合に `?/remote=start` をPOSTして全試合を開始する。この処理により、`match_service_states` に実際のサーバー/レシーバー情報が設定される
6. `load-tests/match-assignments.json` を出力する

## 既知のデータ不具合と修正方法

シードスクリプトはSQLフェーズですべてのテーブルにデータを挿入する。ただし過去の実行では、各試合の開始（手順5）に失敗した際にデータが欠落することがあった。次の問題が発生した場合は、シードを再実行するかクイックフィックスを適用する。

1. **対戦ページで「スコア入力」ボタンが表示されない**: `rubbers.match_id` が NULL になっている。次のSQLで修正する。

   ```sql
   UPDATE rubbers SET match_id = (SELECT id FROM matches WHERE matches.rubber_id = rubbers.id) WHERE rubbers.match_id IS NULL;
   ```

2. **審判ページでプレイヤー選択ができない**: `match_sides` と `match_side_players` が不足している。`scripts/sql/patch-match-sides.sql` を実行して修正する。

3. **`/referee/{matchId}` が500エラーになる**: `match_snapshots` または `match_service_states` が不足しており、`Error: Match snapshot not found at getMatchState` が発生する。シードを再実行するか、次のSQLを手動で実行して挿入する。

   ```sql
   -- 初期スナップショットを挿入（試合ごとに1件、seq_no=0）
   INSERT INTO match_snapshots (match_id, seq_no, state_json, updated_at)
   SELECT id, 0, '{"schemaVersion":1,"matchId":"' || id || '","tournamentId":"tournament-001","courtId":null,"discipline":"MD","status":"scheduled","scoring":{"maxGames":3,"gamesToWin":2,"pointsToWin":21,"winBy":2,"maxPoints":30,"midGameIntervalPoint":11},"currentGameNo":1,"games":[{"gameNo":1,"score":{"A":0,"B":0},"winnerSide":null,"midGameIntervalTaken":false,"changeEndsRequired":false,"changeEndsCompleted":false}],"gamesWon":{"A":0,"B":0},"winnerSide":null,"terminalReason":null,"service":null,"lastSeqNo":0,"createdAt":"' || strftime('%Y-%m-%d %H:%M:%S', 'now') || '","updatedAt":"' || strftime('%Y-%m-%d %H:%M:%S', 'now') || '"}', strftime('%Y-%m-%d %H:%M:%S', 'now')
   FROM matches WHERE id NOT IN (SELECT match_id FROM match_snapshots);

   -- 初期サービス状態を挿入（試合ごとに1件、game_no=1、seq_no=0）
   INSERT INTO match_service_states (match_id, seq_no, game_no, serving_side, server_player_id, receiver_player_id, server_position, receiver_position, service_side, service_number, is_first_servers_game, service_over, updated_at)
   SELECT id, 0, 1, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 0, strftime('%Y-%m-%d %H:%M:%S', 'now')
   FROM matches WHERE id NOT IN (SELECT match_id FROM match_service_states);
   ```

## k6 負荷テストの実行

k6 スクリプトはすべて `load-tests/` にある。管理者として認証し、`match-assignments.json` の試合IDに対してリクエストを送る。

### スコアリングテスト（審判 50 人が同時接続）

```bash
k6 run load-tests/scoring.js -e BASE_URL=https://todai-league-staging.qwg2pfmvzk.workers.dev
```

50人の審判が2分間ラリーのスコアを入力する。各VUは200〜500ms間隔でサイドA/Bを交互に送信する。

### ライブページテスト（視聴者 500 人が同時接続）

```bash
k6 run load-tests/live-page.js -e BASE_URL=https://todai-league-staging.qwg2pfmvzk.workers.dev
```

500人の視聴者が `/live` ページを閲覧する。DOキャッシュを温めるため、VU数を緩やかに増やす（30秒→5VU、30秒→10VU、その後500まで上昇）。

### 複合テスト（視聴者 500 人 + 審判 50 人の同時実行）

```bash
k6 run load-tests/combined.js -e BASE_URL=https://todai-league-staging.qwg2pfmvzk.workers.dev
```

次の2つのシナリオを並列で実行する。

- `live_viewers`: 500VUまで段階的に増やし、`/live` をポーリングする
- `referees`: 50VUまで段階的に増やし、ラリースコアを送信する

## 耐久テスト（LiveBoard / タイムアウト）

2026 年 7 月 5 日の本番障害（504 が全体の 27%、LiveBoard への負荷集中）を踏まえた長時間テストである。上の負荷テストと同じ人数（視聴者 500・審判 50）を「最低限耐えるべきライン」とし、既定で 30 分間負荷をかけ続ける。

| スクリプト                | 見るもの                                                                                                                                                                                                                  |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `load-tests/liveboard.js` | 視聴者が `live-board` チャンネルへの WebSocket 接続を維持し続け（20 秒ごとの ping、スマホ復帰や再読み込みに相当する再接続、resync を実施）、中盤で Wi-Fi 瞬断を想定した一斉再接続を起こす。配信遅延・接続失敗・切断を測る |
| `load-tests/timeout.js`   | WebSocket 接続が切れてポーリングに切り替わった最悪のケース。視聴者が 15 秒ごとに remote query を呼び出し、審判が得点し続ける（キャッシュ失効が起き続ける）状況で 504 / 5xx / タイムアウト / 応答時間を測る                |

どちらのテストでも、審判は実際の審判画面と同じ `rallyWonCommand` / `undoCommand` を呼び出す。「10 回得点 → 10 回 undo」を繰り返してスコアを 0-0〜5-5 に留めることで、試合を終わらせずに長時間実行できる。

### 実行

```bash
# ステージングに対して 30 分(既定)
k6 run load-tests/liveboard.js -e BASE_URL=https://todai-league-staging.qwg2pfmvzk.workers.dev
k6 run load-tests/timeout.js -e BASE_URL=https://todai-league-staging.qwg2pfmvzk.workers.dev

# 時間や人数を変える
k6 run load-tests/timeout.js -e BASE_URL=... -e DURATION=60m -e VIEWERS=500 -e REFEREE_COUNT=50
```

主な環境変数は次のとおり。

| 変数                            | 既定        | 内容                                                   |
| ------------------------------- | ----------- | ------------------------------------------------------ |
| `DURATION` / `RAMP`             | `30m`/`2m`  | 定常負荷の時間 / 立ち上げ時間                          |
| `VIEWERS` / `REFEREE_COUNT`     | `500`/`50`  | 視聴者数 / 審判数                                      |
| `VIEWER_ACCOUNT_COUNT`          | `10`        | 視聴者が使い回すセッション数（下記の注意参照）         |
| `STORM` / `STORM_AT`            | 有効/`10m`  | liveboard.js の一斉再接続。`STORM=0` で無効            |
| `HOLD_MIN_SEC` / `HOLD_MAX_SEC` | `120`/`480` | liveboard.js で 1 接続を保持する秒数                   |
| `POLLS_PER_VISIT`               | `8`         | timeout.js で 1 回ページを開いてからポーリングする回数 |
| `RALLY_INTERVAL_MIN` / `_MAX`   | `0.2`/`0.5` | 審判の入力間隔（秒）。実際より速い高負荷用の値         |

### 合否の目安（thresholds）

- 504・5xx・429・k6 側タイムアウト・remote 関数のエラーが **0 件**
- WebSocket: 接続成功率 > 99%、想定外の切断 < 1%、`hello` 未着 0 件、配信遅延 p95 < 2 秒
- 応答時間: 得点入力 p95 < 1 秒、query p95 < 1.5 秒・最大 15 秒未満、ページ p95 < 2 秒
- サーバーエラー率が 20% を超えたら 1 分後に自動で打ち切る（壊れた状態で課金だけが進むのを防ぐため）

### 注意

- **テストの前後にシードし直す**。途中で止めると得点 → undo のサイクルが中断し、試合が 1-0 などで残る。
- **視聴者アカウントは少数を使い回す**。ログイン系は IP あたり 30 回/分の制限があるため、setup は 2.2 秒間隔でログインする（10 アカウントで約 1 分）。必要な数だけセッションを作れなかった場合は、前提が成り立たなくなるためテストを中止する。
- remote 関数は失敗しても HTTP 200 を返し、得点入力は `{error}` を含む結果を返す。そのため、ステータスコードではなくボディで成否を判定している。
- `ws_update_latency` はサーバー時刻（`updated.at`）との差なので、k6 を動かす PC の時計ずれを含む。
- 504 や LiveBoard の詰まりはローカル（`pnpm preview`）では再現しない。本番相当の確認はステージングで行う（Workers Paid plan の従量課金が発生する）。
- 審判の得点入力では `score` トピックだけを配信するため、`/live` 視聴者の再取得（schedule 更新）はほとんど起きない。試合終了に伴う一斉再取得は再現していない。

### ローカルでの動作確認

本番相当の負荷は測れないが、スクリプトの動作確認はローカルでできる。

`pnpm preview` と同じローカルの D1（`.cloudflare/state`）へテストデータを投入するため、既存の手元データは消える。

```bash
pnpm preview   # 別ターミナル
npx tsx scripts/seed-staging-data.ts --local --base-url=http://localhost:4173
k6 run load-tests/liveboard.js -e BASE_URL=http://localhost:4173 -e VIEWERS=20 -e REFEREE_COUNT=5 -e DURATION=1m -e RAMP=10s -e STORM_AT=40s -e VIEWER_ACCOUNT_COUNT=3
```

### キャッシュ整合性チェック（`cache-consistency.js`）

負荷ではなく動作の正しさを確認するためのスクリプトである。1VU で「得点 → 得点 → 取り消し」を繰り返し、次の点を確かめる。

- 観戦者向けの対抗戦詳細・得点推移が最新の値に追従するか
- 一度最新になった後に古い値へ戻らないか
- 無関係な対抗戦の表示が変わらないか

LiveBoard のキャッシュ（`workers/realtime/src/entryCacheStore.ts`）を変更したときに実行する。

```bash
k6 run load-tests/cache-consistency.js -e BASE_URL=http://localhost:4173
```

- `ROUNDS`（既定 30）、`FRESH_DEADLINE_MS`（既定 2000）で回数と「最新になるまでの許容時間」を変えられる。
- ローカル（localhost）ではエッジキャッシュが無効なので、DO 層（L2）の失効だけを検証できる。
- ステージング等の `*.workers.dev` ではエッジキャッシュ（L1）が効くため、得点直後に再取得すると TTL（対抗戦詳細 10 秒・得点推移 30 秒）が切れるまで古い値が返ることがある。観戦画面は WebSocket の得点データを直接反映するので表示上は追従するが、この検証は既定の 2 秒では失敗する。

### 管理者認証情報のカスタマイズ

```bash
k6 run load-tests/scoring.js -e BASE_URL=https://... -e ADMIN_EMAIL=admin@example.com -e ADMIN_PASSWORD=secret
```

### 試合割り当てファイルのカスタマイズ

```bash
k6 run load-tests/scoring.js -e ASSIGNMENTS_PATH=./my-assignments.json
```

## 動作確認チェックリスト

シード後に、管理者でログインしたブラウザで次の項目を確認する。

- [ ] `/ties/tie-001`: 5種目が表示され、それぞれに「スコア入力」ボタンがある
- [ ] `/referee/match-001`: 審判スコア入力ページが表示される（500エラーにならない）
- [ ] `/live`: ライブスコアが表示される
- [ ] `/admin/ties`: 対戦一覧に status "playing" と表示される
- [ ] データ件数: teams=40, match_sides=200, match_side_players=400, match_snapshots=100, match_service_states=100

## クイックフィックス

シードを再実行せずにデータの不具合を修正する場合は、次のコマンドを実行する。

```bash
DB=2567dcc1-fb46-4269-90b5-04e5605d3c25   # todai-league-staging

# 1. rubbers.match_id のNULLを修正
node scripts/cf.mjs d1 query $DB --sql "UPDATE rubbers SET match_id = (SELECT id FROM matches WHERE matches.rubber_id = rubbers.id) WHERE rubbers.match_id IS NULL;"

# 2. match_sides が不足している場合
node scripts/cf.mjs d1 query $DB --sql "$(cat scripts/sql/patch-match-sides.sql)"

# 3. スナップショット/サービスの不足を確認（各100件が正解）
node scripts/cf.mjs d1 query $DB --sql "SELECT COUNT(*) FROM match_snapshots; SELECT COUNT(*) FROM match_service_states; SELECT COUNT(*) FROM match_sides; SELECT COUNT(*) FROM match_side_players;"
```
