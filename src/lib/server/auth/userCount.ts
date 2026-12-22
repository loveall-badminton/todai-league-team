import { env } from 'cloudflare:workers';

type CountRow = { value: number };

export async function userCount(): Promise<number> {
	if (!env.DB) return 0;
	const result = await env.DB.prepare('select count(*) as value from "user"').first<CountRow>();
	return Number(result?.value ?? 0);
}
