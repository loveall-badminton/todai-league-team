# 東大リーグ団体戦 運営システム

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button.svg)](https://deploy.workers.cloudflare.com/?url=https://github.com/loveall-badminton/todai-league-team)

東大リーグ団体戦の運営とスコア管理を行うWebアプリです。大会の準備から試合の進行、結果の確定までをシステム上でまとめて管理できます。参加者、運営者、観戦者はそれぞれの立場に必要な情報を確認できます。

このシステムは東大リーグ団体戦に合わせて設計しています。ほかの大会で使うこともできますが、個別の大会への対応や機能追加はお約束できません。

## 主な機能

- ライブスコア配信: 各コートのスコアをリアルタイムに反映し、会場の外からも確認できます。
- オーダー管理: チームごとの種目エントリーを提出、承認、公開の順に進めます。
- 対戦カード管理: グループステージと決勝トーナメントの日程、会場、進行状況を管理します。
- 順位の自動計算: 勝敗と得失点差からリーグ順位を集計します。

Git、Node.js、pnpmのインストールやリポジトリのクローンから始める場合は、[ゼロからの環境構築](./docs/admin/getting-started.md)をご覧ください。何も入っていないパソコンへのセットアップから、ローカルでの起動、Cloudflareへのデプロイまでを順に説明しています。

## ブラウザから初回デプロイする（運営者向け）

冒頭のDeploy to Cloudflareバッジを使うと、ターミナルやGitを操作せずに初回のデプロイができます。

1. バッジをクリックしてCloudflareアカウントでログインし、画面の指示に従ってください。
2. プロジェクト名などを確認して設定します。
3. **ビルドとデプロイのコマンドを書き換えます。** 設定画面に最初から入力されているコマンドのままでは、リアルタイム用のWorkerがデプロイされず、D1のmigrationも適用されません。次のように書き換えてください。
   - Build command: `pnpm build`
   - Deploy command: `pnpm run deploy:button`
4. デプロイを始めると、`deploy:button`がD1データベース（`todai-league`）を作成してmigrationを適用します。続いて、Durable Objectsを配置したリアルタイム用のWorker（`todai-league-realtime`）と、アプリのWorkerをデプロイします。

この手順で作られるのは、Deploy Button専用の独立した環境です。`pnpm run deploy`で作成した既存の環境や、手元のD1データベースには接続しません。

`deploy:button`は、アプリのWorkerを初めてデプロイするときに`BETTER_AUTH_SECRET`を作成して登録します。作成に失敗した場合は、Cloudflareダッシュボードの「Workers & Pages」で対象のWorkerを開き、Secretsに`BETTER_AUTH_SECRET`を手動で登録してください。値には安全な方法で生成した強い乱数を使います。登録したら、ダッシュボードの「Retry deploy」で再デプロイしてください。

> [!IMPORTANT]
> Deploy Button経由のデプロイでD1のmigrationやsecretの作成に失敗したときは、ターミナルのコマンドを使わず、Cloudflareダッシュボードから復旧してください。復旧手順は[docs/admin/deployment.md](./docs/admin/deployment.md)にあります。
> Deploy Buttonは、新しい独立環境を最初にセットアップするためのものです。既存環境の更新には[Workers Builds](#コードの更新をデプロイする運営者向けターミナル不要)を使ってください。

## ターミナルから初回デプロイする（開発者向け）

ターミナルで操作する場合や、staging環境も含めて細かく制御したい場合は、`pnpm run deploy`を使います。ブラウザだけで済ませたい場合は、前節のDeploy Buttonを使ってください。

1. 依存パッケージをインストールします。

   ```bash
   pnpm install
   ```

2. Cloudflareにログインします。

   ```bash
   pnpm exec cf auth login
   ```

   複数のCloudflareアカウントにアクセスできる場合は、`.env`の`CLOUDFLARE_ACCOUNT_ID`にデプロイ先のアカウントIDを指定してください。デプロイ用のスクリプトがこの値を使います。

3. 本番環境にデプロイします。

   ```bash
   pnpm run deploy
   ```

   preflightも自動で実行されるため、事前に`pnpm preflight`を実行する必要はありません。`pnpm preflight`は、トラブルが起きたときに単独で環境を診断するためのコマンドです。`pnpm run deploy`では、次の順に処理が進みます。
   1. `pnpm preflight`で環境をチェックする
   2. Viteでビルドする
   3. D1データベース（`todai-league`）を名前で探し、なければ作成する
   4. D1データベースにmigrationを適用する
   5. リアルタイム用のWorkerをデプロイする
   6. アプリのWorkerをデプロイする。`BETTER_AUTH_SECRET`が未設定なら、ここで生成して登録する

   `BETTER_AUTH_SECRET`は自動で生成されます。Gitで管理したり手動でコミットしたりする必要はありません。設定ファイルにD1のIDを書き込む必要もありません。デプロイ済みのWorkerではそれまでと同じD1データベースが引き続き使われます。

4. デプロイ後に表示されたWorkerのURLを開き、`/auth/bootstrap`で管理者アカウントを作成します。`/auth/bootstrap`を使えるのは初回だけです。2回目以降は`/auth/login`からログインしてください。

5. 管理画面で、大会名やルールなどの基本設定を入力します。

6. ユーザーとチームを作成して対戦を生成すれば、運用を始められます。

運用の詳しい手順は[docs/admin/deployment.md](./docs/admin/deployment.md)を参照してください。

## コードの更新をデプロイする（運営者向け、ターミナル不要）

初回セットアップが終わっていれば、以降のコード更新はブラウザだけでデプロイできます。ただし、本番のD1データベースが作成済みで、`BETTER_AUTH_SECRET`がCloudflareダッシュボードのsecretとして登録されている必要があります。

1. GitHubまたはGitLabのWeb画面で、変更をmainブランチにマージまたはプッシュします。
2. Cloudflare側でWorkers Buildsがビルドとデプロイを自動で実行します。使うコマンドは次の2つです。
   - Build command: `pnpm build`
   - Deploy command: `pnpm run deploy:workers-builds`

ダッシュボードの「Retry deploy」や手動でデプロイした場合も、実行されるコマンドは同じです。

### Workers Buildsの初期設定チェックリスト

- [ ] リポジトリをGitHubまたはGitLabに置いている
- [ ] 本番のWorkerとD1データベース（`todai-league`）を作成している
- [ ] `BETTER_AUTH_SECRET`をCloudflareダッシュボードのSecretsに登録している
- [ ] CloudflareダッシュボードでWorkers Buildsを有効にし、本番ブランチを`main`に設定している
- [ ] Build commandを`pnpm build`に設定している
- [ ] Deploy commandを`pnpm run deploy:workers-builds`に設定している
- [ ] corepackまたは`packageManager`フィールドで、Node.js 22.19以上とpnpmを使えるようにしている

詳しくは[docs/admin/deployment.md](./docs/admin/deployment.md)と、次のCloudflare公式ドキュメントを参照してください。

- [Workers Builds 概要](https://developers.cloudflare.com/workers/ci-cd/builds/)
- [Workers Builds 設定](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/)
- [D1 Migrations](https://developers.cloudflare.com/d1/reference/migrations/)
- [Worker Secrets](https://developers.cloudflare.com/workers/configuration/secrets/)

> [!IMPORTANT]
> `deploy:workers-builds`は、作成済みのリソースだけを使います。D1の作成やsecretの生成は行わないので、これらは初回デプロイ時に`pnpm run deploy`かダッシュボードで済ませておいてください。

### ロールバック

WorkerのバージョンはCloudflareダッシュボードからロールバックできます。ただし、D1のmigrationは自動では元に戻りません。データベースの変更を元に戻す必要があるときは、開発者に相談してください。

`BETTER_AUTH_SECRET`などの秘密情報は必ずダッシュボードのsecretで管理し、リポジトリやビルドログに含めないでください。

### ターミナルから更新する場合

Workers Buildsを使わずに開発者が直接デプロイするときは、`pnpm run deploy`を実行します。このコマンドは初回セットアップやstagingでの確認にも使います。preflightは自動で実行されますが、トラブルシューティングのために`pnpm preflight`だけを単独で実行することもできます。

```bash
pnpm run deploy
```

## ローカルで開発する（開発者向け）

Git、Node.js 22.19以上、pnpmのインストール方法は[ゼロからの環境構築](./docs/admin/getting-started.md)にまとめています。

```bash
corepack enable
pnpm install
cp .env.example .env
```

`.env`にはdrizzle-kitで使う環境変数（`CLOUDFLARE_*`など）を書きます。手元でログインまで試すには、`.dev.vars`も作成して`BETTER_AUTH_SECRET`を設定してください。値は次のコマンドで生成できます。

```bash
pnpm dlx auth@latest secret
```

生成した値を`.dev.vars`に貼り付けます。

```
BETTER_AUTH_SECRET="<generated-secret>"
```

ふだんの開発には`pnpm dev`を使います。アプリとリアルタイム用のWorkerを一緒に起動し、手元のD1にmigrationを適用します。D1と認証が使え、コードの変更はすぐ反映されます。ただし、WebSocketは使えないので、ライブ画面は定期的な読み込みで更新されます。

```bash
pnpm dev
```

WebSocketまで含めて本番と同じように確認するなら`pnpm preview`を使います。ビルドしてから起動するので、コードを変更したときは起動し直してください。

```bash
pnpm preview
```

起動したら、`/auth/bootstrap`を開いて管理者アカウントを作成します。URLは`pnpm dev`が`http://localhost:5173`、`pnpm preview`が`http://localhost:4173`です。テスト用のデータを入れる場合は、`pnpm preview`を起動したまま別のターミナルで`pnpm db:seed`を実行してください。`pnpm dev`で動かしている場合は、`pnpm db:seed --base-url=http://localhost:5173`を実行します。

## よく使うコマンド

```bash
pnpm preflight                  # 環境チェック
pnpm run deploy                 # 本番デプロイ（deploy:prodと同じ。CLIやbootstrap用）
pnpm run deploy:staging         # stagingデプロイ
pnpm run deploy:workers-builds  # Workers BuildsのDeploy command用（既存環境のみ）
pnpm run deploy:button          # Deploy to Cloudflareボタンの初回デプロイ用（独立環境）
pnpm dev                        # Vite devサーバー + リアルタイム用Worker（D1、認証あり）
pnpm preview                    # ビルドして本番と同じ構成で起動（WebSocketあり）
pnpm build                      # Viteビルド
pnpm check                      # 型生成 + svelte-check
pnpm lint                       # Prettierのチェック + ESLint
pnpm format                     # Prettierで整形
pnpm test                       # vitest run
pnpm db:migrate:prod            # 本番D1にmigrationを適用
pnpm db:migrate:staging         # staging D1にmigrationを適用
```

## 注意事項

- `BETTER_AUTH_URL`の設定は任意です。未設定のときはリクエストのoriginを使うため、`workers.dev`のURLでも動きます。カスタムドメインに固定したい場合だけ、ダッシュボードのSecretsで設定してください。
- バックアップ用のWorkerは必須ではありません。使う場合は`pnpm backup:deploy`で別にデプロイし、ダッシュボードでアプリのWorkerを開き、Secretsに`BACKUP_WORKER_URL`、`BACKUP_SECRET`、`BACKUP_DOWNLOAD_TOKEN`を設定してください。
- 大会当日に安定して運用するため、Cloudflare Workersの有料プランをおすすめします。利用料金は、各主管団体が契約内容を確認したうえで、それぞれの責任で負担してください。

## 開発とクレジット

- 開発: 東京大学ラブオール
- ソースコード: [GitHub](https://github.com/loveall-badminton/todai-league-team)

本システムは東大リーグ団体戦の運営を支援する目的で東京大学ラブオールが開発したものです。

東京大学ラブオール以外の団体が主管する大会で本システムを使う場合、その大会の運用責任は主管団体が負うものとします。運用にはセットアップ、参加者情報の登録、試合進行、結果確定、公開情報の確認などが含まれます。

東京大学ラブオールは本システムの開発や保守、必要に応じた技術的な助言を行うことがあります。ただし、ほかの団体が主管する大会について、運用上の判断、入力内容、公開情報、試合結果、そのほか本システムの利用で生じた不都合に対する責任は負いません。

## お問い合わせとフィードバック

バグ報告や機能の要望は[GitHub Issues](https://github.com/loveall-badminton/todai-league-team/issues)にお寄せください。機能追加やバグ修正のPull Requestも歓迎します。ただし、すべての提案や修正を採用するとは限りません。

## ライセンス

本システムはMIT Licenseで提供しています。詳しくは[LICENSE](./LICENSE)を参照してください。
