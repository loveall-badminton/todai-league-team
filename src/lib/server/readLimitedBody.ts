/**
 * リクエストの本文を、上限のバイト数まで文字列として読む。上限を超えたら読むのをやめて null を返す。
 * 全部読んでから大きさを確かめると、大きな本文を一度メモリに載せてしまう(Workers は 128 MB まで)。
 * Content-Length が上限を超えていれば読まずに断り、ヘッダーがなくても読みながら数えて止める。
 */
export async function readLimitedBody(request: Request, maxBytes: number): Promise<string | null> {
	const declared = Number(request.headers.get('content-length'));
	if (Number.isFinite(declared) && declared > maxBytes) return null;
	if (request.body === null) return '';

	const reader = request.body.getReader();
	const chunks: Uint8Array[] = [];
	let total = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		total += value.byteLength;
		if (total > maxBytes) {
			await reader.cancel();
			return null;
		}
		chunks.push(value);
	}
	const bytes = new Uint8Array(total);
	let offset = 0;
	for (const chunk of chunks) {
		bytes.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return new TextDecoder().decode(bytes);
}
