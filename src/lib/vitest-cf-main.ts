// cloudflare(workerd)プロジェクトのテスト用の入口。アプリの Worker の入口は adapter-cloudflare が
// ビルドで作るので、テストではこれを使う。
// テストは SELF を使わず、バインディング(env)だけを読む。
export default {
	fetch() {
		return new Response('Not found', { status: 404 });
	}
} satisfies ExportedHandler;
