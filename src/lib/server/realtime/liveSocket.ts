import { env } from 'cloudflare:workers';
import { routePartykitRequest } from 'partyserver';
import { partyRoomHeader } from '#lib/server/realtime/partyRoom.ts';

const PARTY_PATH_PREFIX = '/parties/';

export function isPartyPath(pathname: string): boolean {
	return pathname.startsWith(PARTY_PATH_PREFIX);
}

// routePartykitRequest は渡した env の Durable Object をすべて /parties/<名前>/ に出す。
// ブラウザがつなぐのは LiveBoard だけなので、それだけを入れた env を渡す。パスはこの env の
// キー名から決まるので、キーは LiveBoard(→ /parties/live-board/)にする。
// (同じオブジェクトを渡し続けること。partyserver は env ごとに振り分け表をキャッシュする)
let liveBoardOnlyEnv: Cloudflare.Env | undefined;

/**
 * ブラウザの WebSocket(/parties/live-board/<channel>)をリアルタイム用 Worker の LiveBoard に渡す。
 * セッションの確認は hooks.server.ts が済ませてから呼ぶこと。WebSocket 以外は通さない
 * (LiveBoard の HTTP はサーバー内部からのブロードキャストとキャッシュ用)。
 */
export async function forwardLiveSocket(request: Request): Promise<Response> {
	if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
		return new Response('Not found', { status: 404 });
	}
	liveBoardOnlyEnv ??= { LiveBoard: env.LIVE_BOARD } as unknown as Cloudflare.Env;
	const response = await routePartykitRequest(request, liveBoardOnlyEnv, {
		onBeforeConnect(forwarded, lobby) {
			for (const [name, value] of Object.entries(partyRoomHeader(lobby.name))) {
				forwarded.headers.set(name, value);
			}
			return forwarded;
		}
	});
	return response ?? new Response('Not found', { status: 404 });
}
