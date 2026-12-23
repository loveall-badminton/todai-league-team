import { Server, type Connection, type WSMessage } from 'partyserver';
import {
	liveMessageSchema,
	parseLiveMessage,
	type LiveMessage,
	type LiveUpdatedMessage
} from '../../../src/lib/realtime/channels.ts';
import { computeHeartbeatReply } from './heartbeat';
import { computeResyncReplies } from './resync';
import {
	EntryCacheStore,
	handleEntryCacheRequest,
	invalidationsForMessage
} from './entryCacheStore';
import * as v from 'valibot';

const ALLOWED_INTERNAL_HOST = 'live-board.internal';

// 切断→再接続の間に流れた updated を再送できるようにするための直近バッファ。
// DO インスタンスのメモリ上にのみ保持し、hibernation からの復帰等でリセットされても
// 安全(resolveResyncReplies が resync_failed を返し、クライアント側がフル refresh するだけ)。
const RESYNC_BUFFER_SIZE = 50;

export class LiveBoard extends Server<Env> {
	static options = { hibernate: true };

	// 汎用エントリキャッシュ(グローバル L2)。エッジキャッシュ(PoP ローカル)のミス時に
	// ここを参照することで、D1 への再計算を「PoP 数 × TTL」から「失効イベントごとに1回」に抑える。
	// broadcast の topics(スコア更新は試合単位)に該当するエントリだけを失効させる。
	// hibernation でメモリが消えても storage から復元できる。詳細は entryCacheStore.ts。
	private entryStore = new EntryCacheStore(this.ctx.storage);

	// resync 用の直近 updated バッファと単調増加 seqNo (DO インスタンスメモリのみ)
	private recentMessages: LiveUpdatedMessage[] = [];
	private nextSeqNo = 1;

	async onConnect(connection: Connection) {
		const hello: LiveMessage = {
			type: 'hello',
			at: new Date().toISOString(),
			seqNo: this.nextSeqNo - 1
		};
		connection.send(JSON.stringify(hello));
	}

	async onMessage(connection: Connection, message: WSMessage) {
		if (typeof message !== 'string') return;
		let raw: unknown;
		try {
			raw = JSON.parse(message);
		} catch {
			return;
		}
		const parsed = parseLiveMessage(raw);
		if (!parsed) return;

		const heartbeatReply = computeHeartbeatReply(parsed);
		if (heartbeatReply) {
			connection.send(JSON.stringify(heartbeatReply));
			return;
		}
		for (const reply of computeResyncReplies(parsed, this.recentMessages)) {
			connection.send(JSON.stringify(reply));
		}
	}

	async onRequest(request: Request): Promise<Response> {
		const url = new URL(request.url);
		const isInternal = url.hostname === ALLOWED_INTERNAL_HOST;
		if (!isInternal) {
			return Response.json({ ok: false, error: 'forbidden' }, { status: 403 });
		}

		if (url.pathname === '/cache/entry') {
			const response = await handleEntryCacheRequest(this.entryStore, request);
			if (response) return response;
		}

		if (request.method === 'POST') {
			let raw: unknown;
			try {
				raw = await request.json();
			} catch {
				return Response.json({ ok: false, error: 'invalid json' }, { status: 400 });
			}
			const parsed = v.safeParse(liveMessageSchema, raw);
			if (!parsed.success) {
				return Response.json({ ok: false, error: 'invalid message' }, { status: 400 });
			}
			// 更新ブロードキャストと同時に、関係するキャッシュエントリをグローバルに失効させる。
			// クライアントはこのメッセージを受けて即再取得するため、broadcast 前に完了させる。
			let outgoing: LiveMessage = parsed.output;
			if (parsed.output.type === 'updated') {
				await this.entryStore.invalidate(invalidationsForMessage(parsed.output));
				outgoing = this.bufferOutgoingUpdate(parsed.output);
			}
			this.broadcast(JSON.stringify(outgoing));
			return Response.json({ ok: true });
		}
		return new Response('Not found', { status: 404 });
	}

	private bufferOutgoingUpdate(message: LiveUpdatedMessage): LiveUpdatedMessage {
		const withSeq: LiveUpdatedMessage = { ...message, seqNo: this.nextSeqNo++ };
		this.recentMessages.push(withSeq);
		if (this.recentMessages.length > RESYNC_BUFFER_SIZE) {
			this.recentMessages.shift();
		}
		return withSeq;
	}

	async onClose() {
		// no-op
	}

	async onError() {
		// no-op
	}
}
