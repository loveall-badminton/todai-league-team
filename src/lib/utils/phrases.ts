import { Parser, jaModel } from 'budoux';

// 日本語の文を、改行してよい位置(文節の切れ目)で区切る。BudouX の日本語モデルを使う。
// Android の Chrome は CSS の word-break: auto-phrase で同じことができるが、iPhone の Safari はできないので、
// 区切り位置をこちらで決めて <wbr> を入れる(PhraseText)。
const parser = new Parser(jaModel);

/** 文を文節に分ける。つなげると元の文に戻る */
export function splitPhrases(text: string): string[] {
	return text ? parser.parse(text) : [];
}
