---
title: デプロイと運用
description: Cloudflare Workers へのデプロイ手順、更新方法、トラブルシューティング、ロールバックの注意点です。
order: 5
---

このページは、初めてシステムをデプロイする運営者や、更新作業を担当する運営者向けのガイドです。コマンドの詳細な動作については開発者に確認してください。

## 前提条件

作業を始める前に、以下を準備してください。

Git、Node.js、pnpm のインストールやリポジトリのクローンがまだの場合は、先に[ゼロからの環境構築](./getting-started.md)を済ませてください。

- [ ] Cloudflare アカウントを持っている
- [ ] ブラウザからアクセスできる（Deploy Button を使う場合）
- [ ] このリポジトリをローカルに clone している（CLI を使う場合）
- [ ] Node.js 22.19 以上と pnpm をインストールしている（CLI を使う場合）
- [ ] `corepack enable && pnpm install` を実行している（CLI を使う場合）

## ブラウザからの初回セットアップ（Deploy to Cloudflare ボタン）

ターミナルや Git 操作なしで、ブラウザから初回デプロイできます。

1. README 上部の **Deploy to Cloudflare** バッジをクリックします。
2. Cloudflare アカウントでログインし、画面の案内に従って進めます。
3. 設定画面のビルドとデプロイのコマンドを、次のように書き換えます。最初から入っているコマンドのままでは、リアルタイム用の Worker のデプロイや D1 の migration が行われず、アプリが動きません。

   | 項目           | 値                       |
   | -------------- | ------------------------ |
   | Build command  | `pnpm build`             |
   | Deploy command | `pnpm run deploy:button` |

4. デプロイを始めると、`deploy:button` が次の処理を順に行います。
   1. D1 データベース `todai-league` を探し、なければ作成します。
   2. D1 に migration を適用します。
   3. Durable Objects を置くリアルタイム用の Worker（`todai-league-realtime`）をデプロイします。
   4. アプリの Worker をデプロイします。`BETTER_AUTH_SECRET` がなければ、ここで生成してデプロイと同時に登録します。

この手順では **Deploy Button 専用の独立した環境** を作成します。既存の `pnpm run deploy` 環境や手元の D1 データベースには接続しません。以降の push でも同じコマンドが実行されますが、2 回目からは作成済みの D1 と secret をそのまま使います。

`BETTER_AUTH_SECRET` の作成に失敗した場合は、Cloudflare ダッシュボードから手動で作成し、再デプロイを実行してください。手順は下記の「ボタン経路での復旧」にあります。

- [Deploy to Cloudflare ボタン（公式）](https://developers.cloudflare.com/workers/platform/deploy-buttons/)
- [Workers Builds 概要](https://developers.cloudflare.com/workers/ci-cd/builds/)
- [Workers Builds 設定](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/)

## 初回デプロイ（CLI 経由）

ターミナルを使える開発者が操作する場合や、staging 環境を含めて細かく制御したい場合は、こちらを使ってください。ブラウザだけで済ませたい場合は、上の節の Deploy Button を利用してください。

### 1. Cloudflare へのログイン

ターミナルで次のコマンドを実行してください。

```bash
pnpm exec cf auth login
```

ブラウザが開いて許可を求められたら、承認してください。

複数の Cloudflare アカウントにアクセスできる場合は、`.env` の `CLOUDFLARE_ACCOUNT_ID` にデプロイ先のアカウント ID を書いてください。`pnpm run deploy` などのスクリプトはこの値を使います。`cf` を直接実行するときは、`node scripts/cf.mjs <コマンド>` を使うと同じ値が渡されます。

### 2. デプロイ実行

```bash
pnpm run deploy
```

`pnpm run deploy` を実行すると、次の処理が順に行われます。先頭の環境チェック（preflight）も自動で実行されますが、トラブルシューティング時には診断コマンドとして `pnpm preflight` を単体で使うこともできます。

1. `pnpm preflight` で環境をチェックします。
2. アプリをビルドします。
3. D1 データベース（`todai-league`）を名前で探し、なければ作成します。
4. D1 データベースに migration を適用します。
5. リアルタイム用の Worker をデプロイします。
6. アプリの Worker をデプロイします。`BETTER_AUTH_SECRET` が未設定なら、ここで生成してデプロイと同時に登録します。

`BETTER_AUTH_SECRET` は自動で作成されます。Git に含めたり、チャットに貼ったりしないでください。

設定ファイル（`cloudflare.config.ts`）には本番 D1 の ID を書きません。デプロイ済みの Worker はそれまでの D1 バインディングをそのまま引き継ぎます。初めてデプロイする Worker は同じ名前の D1 データベースに接続されます。

### 3. リソースの確認

初回セットアップをブラウザだけで済ませたい場合は README 上部の **Deploy to Cloudflare** バッジから進め、開発者が細かく制御したい場合は `pnpm run deploy` を使ってください。Deploy Button は **新規の独立した環境** を初回セットアップするときだけ使い、既存の本番環境や staging 環境の更新には Workers Builds を使ってください。**デプロイ後は必ず Cloudflare ダッシュボードで作成されたリソースを確認してください**。

確認する主なリソースは次のとおりです。

- Workers & Pages（アプリの Worker と、リアルタイム用の Worker `todai-league-realtime`）
- D1 データベース（`todai-league` または `todai-league-staging`）
- Durable Objects（`RealtimeLiveBoard`、`RealtimeMatchActionCoordinator`）
- R2（バックアップ Worker を使う場合）

### 4. 管理者アカウントの作成

デプロイ後に表示された Worker URL を使い、次の URL にアクセスしてください。

```
https://<your-worker-url>/auth/bootstrap
```

`/auth/bootstrap` は初回のみ有効です。管理者アカウントを作成した後はアクセスできなくなります。

### 5. 大会の基本設定

管理者アカウントでログインしたら、設定画面から次の項目を入力してください。

- 大会名
- 使用ルール
- その他の大会基本情報

### 6. ユーザー・チームの作成

- 「ユーザー管理」から運営アカウントや審判アカウントを発行します。
- 「チーム」から参加チームと選手を登録します。
- 必要に応じて A / B リーグに振り分けます。

## 通常の更新：ターミナル不要（Workers Builds）

初回セットアップが完了し、次の条件がすべてそろっていれば、以降のコード更新は **ブラウザだけ** で行えます。

- 本番用 D1 データベース（`todai-league`）が作成されている
- `BETTER_AUTH_SECRET` が Cloudflare ダッシュボードの **Secrets** に設定されている
- リポジトリが GitHub または GitLab に接続されている

### 操作手順

1. GitHub / GitLab の Web UI で main ブランチに変更をマージまたはプッシュします。
2. Cloudflare ダッシュボードの Workers Builds が自動で次のコマンドを実行します。
   - Build command: `pnpm build`
   - Deploy command: `pnpm run deploy:workers-builds`

ダッシュボードから「Retry deploy」や手動でのデプロイを実行した場合も、同じ Build / Deploy コマンドが実行されます。`deploy:workers-builds` は、まず migration を適用し、続いてリアルタイム用の Worker、アプリの Worker の順にデプロイします。

### ダッシュボード設定詳細（初回のみ）

1. [Cloudflare ダッシュボード](https://dash.cloudflare.com/) → Workers & Pages → アプリの Worker を開きます。
2. **Workers Builds** タブ（または CI/CD / Builds）から Git リポジトリを連携します。
3. 本番ブランチは `main` を指定します。
4. ビルド設定を入力します。

   | 項目           | 値                               |
   | -------------- | -------------------------------- |
   | Build command  | `pnpm build`                     |
   | Deploy command | `pnpm run deploy:workers-builds` |

5. pnpm は `package.json` の `packageManager` フィールドと corepack によって自動で有効になります。ダッシュボードで Node.js のバージョンを指定できる場合は、22.19 以上を選んでください。

### Workers Builds での secret 管理

`BETTER_AUTH_SECRET` は **必ず Cloudflare ダッシュボードの Secrets から作成**し、リポジトリやビルドログに含めないでください。`deploy:workers-builds` は秘密情報を一切作成せず、書き換えも行いません。設定されていない場合は、アプリの Worker をデプロイする前に処理が止まります。

- [Worker Secrets 公式ドキュメント](https://developers.cloudflare.com/workers/configuration/secrets/)

### ロールバック

Cloudflare ダッシュボードから Worker を以前のバージョンへロールバックできます。ただし、**D1 migration は自動では元に戻りません**。データベースの変更を元に戻す必要がある場合は、開発者に相談してください。

### 公式ドキュメント

- [Workers Builds 概要](https://developers.cloudflare.com/workers/ci-cd/builds/)
- [Workers Builds 設定](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/)
- [D1 Migrations](https://developers.cloudflare.com/d1/reference/migrations/)

## ターミナルからの本番更新

Workers Builds を使わず、開発者や権限を持つ運営者が直接実行する場合は `pnpm run deploy` を使います。

```bash
pnpm run deploy
```

migration が追加されている場合は、Worker をデプロイする前に自動で適用されます。migration だけを適用したいときは `pnpm db:migrate:prod` を使います。

## Staging 環境

staging の Worker（`todai-league-staging`、リアルタイム用は `todai-league-realtime-staging`）と D1（`todai-league-staging`）は、`cloudflare.environments.ts` の `staging` で定義されています。

```bash
pnpm run deploy:staging
```

staging は本番に反映する前の動作確認用で、本番データには影響しません。本番と同じく `scripts/deploy.mjs` を使って、D1 の確認 → migration → リアルタイム用の Worker → アプリの Worker の順に処理が進みます。

## ロールバック

Worker のコードと設定を直前のバージョンに戻すには、Cloudflare ダッシュボードで Workers & Pages → 対象 Worker → **Deployments** を開き、ロールバックしたいバージョンを選択します。リアルタイム用の Worker とアプリの Worker は別々に戻せます。

> [!WARNING]
> Worker をロールバックするとコードと設定は元に戻りますが、**D1 の migration は元に戻りません**。データベースの変更を元に戻す必要がある場合は、開発者に相談してください。

## ボタン経路での復旧（ターミナル不要）

Deploy Button 経路で D1 migration や secret の作成に失敗した場合は、ターミナルを使わずに Cloudflare ダッシュボードから復旧できます。

### D1 migration に失敗した場合

1. [Cloudflare ダッシュボード](https://dash.cloudflare.com/) → **Workers & Pages** → **D1** を開き、`todai-league` データベースが存在するか確認します。
2. Workers Builds の設定で、Build command が `pnpm build`、Deploy command が `pnpm run deploy:button` になっているか確認します。
3. ダッシュボードから **Retry deploy** を実行します。

### `BETTER_AUTH_SECRET` の作成に失敗した場合

1. ダッシュボード → **Workers & Pages** → 対象 Worker → **Secrets** を開きます。
2. `BETTER_AUTH_SECRET` を追加します。値には、安全な方法で生成した強固な乱数を設定してください。
3. ダッシュボードから **Retry deploy** を実行します。

secret の値はリポジトリやビルドログに含めないでください。

## トラブルシューティング

### `pnpm preflight` で `[BLOCKER]` が出る

表示された項目を修正してください。多くの場合、以下のいずれかです。

- Node.js のバージョンが 22.19 未満になっている
- `pnpm install` を実行していない
- `pnpm exec cf auth login` を実行していない

### `pnpm dev` や `pnpm preview` で `BETTER_AUTH_SECRET is not configured`

手元では秘密鍵を `.dev.vars` から読み込みます。`.dev.vars` を作成し、`BETTER_AUTH_SECRET` を設定してください。

```bash
pnpm dlx auth@latest secret
```

生成された値を次のように `.dev.vars` に貼り付けます。

```
BETTER_AUTH_SECRET="<generated-secret>"
```

`.env` は drizzle-kit 用の変数に使うため、アプリには反映されません。

### デプロイが `More than one account available` で止まる

ログイン中のユーザーが複数のアカウントにアクセスできる状態です。`.env` の `CLOUDFLARE_ACCOUNT_ID` にデプロイ先のアカウント ID を書いてください。

### カスタムドメインを使いたい

`workers.dev` の URL でも動作します。カスタムドメインに固定したい場合のみ、ダッシュボード → Workers & Pages → アプリの Worker → **Secrets** に `BETTER_AUTH_URL` を追加し、カスタムドメインの URL（例：`https://badminton.example.com`）を入力してください。

### Workers Builds で `D1 database "todai-league" was not found` と出る

`deploy:workers-builds` は構築済みの環境専用で、D1 データベースを作成しません。初回デプロイを `pnpm run deploy` か Deploy Button で済ませてから、もう一度デプロイしてください。

### Workers Builds で `BETTER_AUTH_SECRET is not set` と出る

`BETTER_AUTH_SECRET` が Cloudflare ダッシュボードの secret として設定されていません。ダッシュボード → Workers & Pages → 対象 Worker → **Secrets** から `BETTER_AUTH_SECRET` を作成してください。値は `pnpm dlx auth@latest secret` などで生成できます。

### スマホの画面でエラーが出たと言われた

画面で起きたエラーは、利用者のスマホからサーバーへ送られ、ログに残ります。ダッシュボード → Workers & Pages → アプリの Worker → **Logs** を開き、`event` が `client_error` の行を絞り込んでください。エラーの内容、起きたページ、アカウント、端末のブラウザが分かります。同じエラーは 1 回の読み込みで 1 回だけ、多くても 5 件まで送られます。

## 開発者への引き継ぎ

以下は、運営者から開発者へ確認が必要な項目です。

- migration の追加・変更履歴
- カスタムドメイン・`BETTER_AUTH_URL` の設定有無
- バックアップ Worker のデプロイ状況
- D1 / Durable Objects の手動補正が必要なケース
