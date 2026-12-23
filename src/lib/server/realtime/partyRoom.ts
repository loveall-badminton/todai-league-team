/**
 * partyserver は部屋の名前を ctx.id.name から読む。手元で別プロセスの Worker の Durable Object を
 * 呼ぶと(e2e の dev registry 経由)名前が届かないので、partyserver が代わりに読むヘッダーでも渡す。
 */
export function partyRoomHeader(room: string): Record<string, string> {
	return { 'x-partykit-room': room };
}
