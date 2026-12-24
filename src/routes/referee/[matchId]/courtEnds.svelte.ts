import { loadJsonFromLocalStorage, saveJsonToLocalStorage } from '#lib/utils/localStorage.ts';
import * as v from 'valibot';

const courtSideSchema = v.picklist(['left', 'right']);
const manualChangeCountSchema = v.pipe(v.number(), v.integer(), v.minValue(0));

/**
 * 審判から見たコートの左右(エンド)。A 側の最初の位置とエンド交代の回数を、
 * 端末の localStorage に試合ごとに保存する。
 */
export class CourtEnds {
	#sideAStartsLeft = $state(true);
	#manualChangeCount = $state(0);
	#matchId: () => string;

	constructor(matchId: () => string) {
		this.#matchId = matchId;
	}

	get #courtSideKey() {
		return `referee_side_${this.#matchId()}`;
	}

	get #manualChangeCountKey() {
		return `referee_changecount_${this.#matchId()}`;
	}

	/** A 側が今、左にいるか */
	get sideAIsLeft() {
		return this.#manualChangeCount % 2 === 0 ? this.#sideAStartsLeft : !this.#sideAStartsLeft;
	}

	/** 保存してある左右を読み込む。localStorage を使うので onMount から呼ぶ */
	load() {
		const stored = loadJsonFromLocalStorage(this.#courtSideKey, courtSideSchema);
		if (stored === 'right') this.#setSideAStartsLeft(false);
		else if (stored === 'left') this.#setSideAStartsLeft(true);

		this.#manualChangeCount =
			loadJsonFromLocalStorage(this.#manualChangeCountKey, manualChangeCountSchema) ?? 0;
	}

	changeEnds() {
		this.#manualChangeCount += 1;
		saveJsonToLocalStorage(
			this.#manualChangeCountKey,
			manualChangeCountSchema,
			this.#manualChangeCount
		);
	}

	#setSideAStartsLeft(value: boolean) {
		this.#sideAStartsLeft = value;
		saveJsonToLocalStorage(this.#courtSideKey, courtSideSchema, value ? 'left' : 'right');
	}
}
