// Node で動く vitest の server プロジェクトには `cloudflare:workers` が無いので、vite.config.ts の
// alias でこのファイルに向ける。各テストは vi.mock('cloudflare:workers', ...) で中身を差し替える。
export const env = {} as Cloudflare.Env;

export function waitUntil(promise: Promise<unknown>): void {
	void promise;
}
