---
title: デプロイと運用
description: Cloudflare Workers へのデプロイ手順、更新方法、トラブルシューティング、ロールバックの注意点です。
order: 5
---

本ページは、システムを初めてデプロイする運営者や、更新作業を担当する運営者向けのガイドです。コマンドの詳細な動作については開発者に確認してください。

## 前提条件

作業を始める前に、以下を準備してください。

Git、Node.js、pnpmのインストールやリポジトリのクローンがまだの場合は、先に[ゼロからの環境構築](./getting-started.md)を済ませてください。

- [ ] Cloudflare アカウントを所持している
- [ ] ブラウザからアクセスできる（Deploy Button を使う場合）
- [ ] 本リポジトリをローカルに clone 済み（CLI を使う場合）
- [ ] Node.js 22.19 以上、pnpm がインストール済み（CLI を使う場合）
- [ ] `corepack enable && pnpm install` を実行済み（CLI を使う場合）

## ブラウザからの初回セットアップ（Deploy to Cloudflare ボタン）

ターミナルや Git 操作なしで、ブラウザから初回デプロイできます。

1. README 上部の **Deploy to Cloudflare** バッジをクリックします。
2. Cloudflare アカウントでログインし、表示されるプロンプトに従います。
3. 設定画面のビルドとデプロイのコマンドを、次のように書き換えます。設定画面に最初から入っているコマンドのままでは、リアルタイム用の Worker と D1 の migration が用意されず、アプリが動きません。

   | 項目           | 値                       |
   | -------------- | ------------------------ |
   | Build command  | `pnpm build`             |
   | Deploy command | `pnpm run deploy:button` |

4. デプロイを始めると、`deploy:button` が次を順に行います。
   1. D1 データベース `todai-league` を探し、なければ作成する
   2. D1 に migration を適用する
   3. Durable Objects を置くリアルタイム用の Worker（`todai-league-realtime`）をデプロイする
   4. アプリの Worker をデプロイする。`BETTER_AUTH_SECRET` がなければ生成し、デプロイと同時に登録する

この経路は **Deploy Button 専用の隔離された環境** を作成します。既存の `pnpm run deploy` 環境や手元の D1 データベースには接続しません。以後の push でも同じコマンドが実行されますが、2 回目からは作成済みの D1 と secret をそのまま使います。

`BETTER_AUTH_SECRET` の作成に失敗した場合は、Cloudflare ダッシュボードから手動で作成し、再デプロイをトリガーしてください（下記「ボタン経路での復旧」を参照）。

- [Deploy to Cloudflare ボタン（公式）](https://developers.cloudflare.com/workers/platform/deploy-buttons/)
- [Workers Builds 概要](https://developers.cloudflare.com/workers/ci-cd/builds/)
- [Workers Builds 設定](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/)

## 初回デプロイ（CLI 経由）

ターミナルが使える開発者や、staging 環境を含めて細かく制御したい場合はこちらを使ってください。ブラウザだけで済ませたい場合は上記の Deploy Button を利用してください。

### 1. Cloudflare へのログイン

ターミナルで以下を実行してください。

```bash
pnpm exec cf auth login
```

ブラウザが開いて許可を求められたら、承認してください。

ログインしたユーザーが複数の Cloudflare アカウントにアクセスできる場合は、`.env` の `CLOUDFLARE_ACCOUNT_ID` にデプロイ先のアカウント ID を書いてください。`pnpm run deploy` などのスクリプトはこの値を使います。`cf` を直接使うときは `node scripts/cf.mjs <コマンド>` で同じ値が渡ります。

### 2. デプロイ実行

```bash
pnpm run deploy
```

`pnpm run deploy` は以下を順に行います。環境チェック（preflight）も自動で実行されます。`pnpm preflight` はトラブルシューティング時に個別に使える診断コマンドです。

1. 環境チェック (`pnpm preflight`)
2. アプリをビルドする
3. D1 データベース（`todai-league`）を名前で探し、なければ作成する
4. D1 データベースに migration を適用する
5. リアルタイム用の Worker をデプロイする
6. アプリの Worker をデプロイする。`BETTER_AUTH_SECRET` が未設定なら、ここで生成してデプロイと同時に登録する

`BETTER_AUTH_SECRET` は自動作成されます。Git に含めたり、チャットに貼ったりしないでください。

設定ファイル（`cloudflare.config.ts`）には本番 D1 の ID を書きません。デプロイ済みの Worker は、それまでの D1 バインディングをそのまま引き継ぎます。初めてデプロイする Worker は、同じ名前の D1 データベースにつながります。

### 3. リソースの確認

初回セットアップは、ブラウザだけで済ませたい場合は README 上部の **Deploy to Cloudflare** バッジから、開発者が細かく制御したい場合は `pnpm run deploy` を使ってください。Deploy Button は **新規の隔離環境** の初回セットアップに使用できますが、既存の本番環境や staging 環境を更新する用途には使わず、Workers Builds を使用してください。**デプロイ後は必ず Cloudflare ダッシュボードで生成されたリソースを確認してください**。

確認すべき主なリソース：

- Workers & Pages（アプリの Worker と、リアルタイム用の Worker `todai-league-realtime`）
- D1 データベース（`todai-league` または `todai-league-staging`）
- Durable Objects（`RealtimeLiveBoard`、`RealtimeMatchActionCoordinator`）
- R2（バックアップ Worker を使う場合）

### 4. 管理者アカウントの作成

デプロイ後に表示された Worker URL を開き、以下にアクセスしてください。

```
https://<your-worker-url>/auth/bootstrap
```

`/auth/bootstrap` は初回のみ有効です。管理者アカウントを作成した後はアクセスできなくなります。

### 5. 大会の基本設定

管理者アカウントでログイン後、設定画面から以下を入力してください。

- 大会名
- 使用ルール
- その他の大会基本情報

### 6. ユーザー・チームの作成

- 「ユーザー管理」から運営アカウントや審判アカウントを発行する
- 「チーム」から参加チームと選手を登録する
- 必要に応じて A / B リーグに振り分ける

## 通常の更新：ターミナル不要（Workers Builds）

初回セットアップが完了し、以下が満たされている場合、以降のコード更新は **ブラウザだけ** で行えます。

- 本番用 D1 データベース（`todai-league`）が作成済み
- `BETTER_AUTH_SECRET` が Cloudflare ダッシュボードの **Secrets** から設定済み
- リポジトリが GitHub または GitLab に接続済み

### 操作手順

1. GitHub / GitLab の Web UI で main ブランチに変更をマージまたはプッシュします。
2. Cloudflare ダッシュボードの Workers Builds が自動的に以下を実行します。
   - Build command: `pnpm build`
   - Deploy command: `pnpm run deploy:workers-builds`

ダッシュボードから「Retry deploy」や手動トリガーを実行した場合も、同じ Build / Deploy コマンドが実行されます。`deploy:workers-builds` は migration の適用、リアルタイム用の Worker、アプリの Worker の順にデプロイします。

### ダッシュボード設定詳細（初回のみ）

1. [Cloudflare ダッシュボード](https://dash.cloudflare.com/) → Workers & Pages → アプリの Worker を開きます。
2. **Workers Builds** タブ（または CI/CD / Builds）から Git リポジトリを連携します。
3. 本番ブランチは `main` を指定します。
4. ビルド設定を入力します。

   | 項目           | 値                               |
   | -------------- | -------------------------------- |
   | Build command  | `pnpm build`                     |
   | Deploy command | `pnpm run deploy:workers-builds` |

5. pnpm は `package.json` の `packageManager` フィールドと corepack で自動的に有効化されます。ダッシュボードで Node バージョンを指定できる場合は 22.19 以上を選択してください。

### Workers Builds での secret 管理

`BETTER_AUTH_SECRET` は **必ず Cloudflare ダッシュボードの Secrets から作成** し、リポジトリやビルドログに含めないでください。`deploy:workers-builds` は秘密情報を一切生成・書き換えしません。設定されていなければ、アプリの Worker をデプロイする前に止まります。

- [Worker Secrets 公式ドキュメント](https://developers.cloudflare.com/workers/configuration/secrets/)

### ロールバック

Cloudflare ダッシュボードから Worker のバージョンロールバックができます。ただし **D1 migration は自動で巻き戻りません**。データベースの変更を元に戻す必要がある場合は、開発者に相談してください。

### 公式ドキュメント

- [Workers Builds 概要](https://developers.cloudflare.com/workers/ci-cd/builds/)
- [Workers Builds 設定](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/)
- [D1 Migrations](https://developers.cloudflare.com/d1/reference/migrations/)

## ターミナルからの本番更新

Workers Builds を使わず、開発者や特権を持つ運営者が直接実行する場合は `pnpm run deploy` を使います。

```bash
pnpm run deploy
```

migration が追加されている場合は、Worker をデプロイする前に自動的に適用されます。migration だけを適用したいときは `pnpm db:migrate:prod` を使います。

## Staging 環境

staging の Worker（`todai-league-staging`、リアルタイム用は `todai-league-realtime-staging`）と D1（`todai-league-staging`）は、`cloudflare.environments.ts` の `staging` で定義されています。

```bash
pnpm run deploy:staging
```

staging は本番投入前の動作確認用です。本番データに影響を与えません。本番と同じく `scripts/deploy.mjs` でデプロイされ、D1 の確認 → migration → リアルタイム用の Worker → アプリの Worker の順に実行されます。

## ロールバック

Worker のコードと設定を直前のバージョンに戻すには、Cloudflare ダッシュボードで Workers & Pages → 対象 Worker → **Deployments** を開き、ロールバックしたいバージョンを選択します。リアルタイム用の Worker とアプリの Worker は別々に戻せます。

> [!WARNING]
> Worker のロールバックはコードと設定を巻き戻しますが、**D1 の migration は巻き戻しません**。データベースの変更を元に戻す必要がある場合は、開発者と相談してください。

## ボタン経路での復旧（ターミナル不要）

Deploy Button 経路で D1 migration や secret 作成に失敗した場合、ターミナルを使わずに Cloudflare ダッシュボードから復旧できます。

### D1 migration に失敗した場合

1. [Cloudflare ダッシュボード](https://dash.cloudflare.com/) → **Workers & Pages** → **D1** を開き、`todai-league` データベースが存在するか確認します。
2. Workers Builds の設定で、Build command が `pnpm build`、Deploy command が `pnpm run deploy:button` になっているか確認します。
3. ダッシュボードから **Retry deploy** を実行します。

### `BETTER_AUTH_SECRET` の作成に失敗した場合

1. ダッシュボード → **Workers & Pages** → 対象 Worker → **Secrets** を開きます。
2. `BETTER_AUTH_SECRET` を追加します（値は強固な乱数を安全な方法で生成してください）。
3. ダッシュボードから **Retry deploy** を実行します。

secret 値はリポジトリやビルドログに含めないでください。

## トラブルシューティング

### `pnpm preflight` で `[BLOCKER]` が出る

表示された項目を修正してください。多くの場合、以下のいずれかです。

- Node.js のバージョンが 22.19 未満
- `pnpm install` が未実行
- `pnpm exec cf auth login` が未実行

### `pnpm dev` や `pnpm preview` で `BETTER_AUTH_SECRET is not configured`

手元では秘密鍵を `.dev.vars` から読み込みます。`.dev.vars` を作成し、`BETTER_AUTH_SECRET` を設定してください。

```bash
pnpm dlx auth@latest secret
```

生成された値を `.dev.vars` に貼り付けます：

```
BETTER_AUTH_SECRET="<generated-secret>"
```

`.env` は drizzle-kit 用の変数に使用するため、アプリには反映されません。

### デプロイが `More than one account available` で止まる

ログインしたユーザーが複数のアカウントにアクセスできます。`.env` の `CLOUDFLARE_ACCOUNT_ID` にデプロイ先のアカウント ID を書いてください。

### カスタムドメインを使いたい

`workers.dev` の URL でも動作します。カスタムドメインを強制したい場合のみ、ダッシュボード → Workers & Pages → アプリの Worker → **Secrets** に `BETTER_AUTH_URL` を追加し、値にカスタムドメインの URL（例：`https://badminton.example.com`）を入力してください。

### Workers Builds で `D1 database "todai-league" was not found` と出る

`deploy:workers-builds` は既存のプロビジョニング済み環境専用で、D1 データベースを作成しません。初回デプロイを `pnpm run deploy` か Deploy Button で済ませてから、もう一度デプロイしてください。

### Workers Builds で `BETTER_AUTH_SECRET is not set` と出る

`BETTER_AUTH_SECRET` が Cloudflare ダッシュボードの secret として設定されていません。ダッシュボード → Workers & Pages → 対象 Worker → **Secrets** から `BETTER_AUTH_SECRET` を作成してください。値は `pnpm dlx auth@latest secret` などで生成できます。

## 開発者への引き継ぎ

以下は、運営者から開発者へ確認が必要なトピックです。

- migration の追加・変更履歴
- カスタムドメイン・`BETTER_AUTH_URL` の設定有無
- バックアップ Worker のデプロイ状況
- D1 / Durable Objects の手動補正が必要な事象
