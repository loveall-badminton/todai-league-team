// cloudflare(workerd)プロジェクトのテスト用の入口。wrangler.jsonc の main はビルドで書き出す
// .svelte-kit/cloudflare/_worker.js なので、ビルド前に読もうとして警告が出ないよう、これを使う。
// テストは SELF を使わず、バインディング(env)だけを読む。
export default {
	fetch() {
		return new Response('Not found', { status: 404 });
	}
} satisfies ExportedHandler;
