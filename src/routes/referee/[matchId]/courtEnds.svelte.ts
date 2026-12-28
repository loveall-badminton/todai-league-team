import { PersistedState } from '#lib/utils/persistedState.svelte.ts';
import * as v from 'valibot';

const courtSideSchema = v.picklist(['left', 'right']);
const manualChangeCountSchema = v.pipe(v.number(), v.integer(), v.minValue(0));

/**
 * 審判から見たコートの左右(エンド)。A 側の最初の位置とエンド交代の回数を、
 * 端末の localStorage に試合ごとに保存する。
 */
export class CourtEnds {
	#sideAStart: PersistedState<typeof courtSideSchema>;
	#manualChangeCount: PersistedState<typeof manualChangeCountSchema>;

	constructor(matchId: () => string) {
		this.#sideAStart = new PersistedState(
			() => `referee_side_${matchId()}`,
			courtSideSchema,
			'left'
		);
		this.#manualChangeCount = new PersistedState(
			() => `referee_changecount_${matchId()}`,
			manualChangeCountSchema,
			0
		);
	}

	/** A 側が今、左にいるか */
	get sideAIsLeft() {
		const startsLeft = this.#sideAStart.current === 'left';
		return this.#manualChangeCount.current % 2 === 0 ? startsLeft : !startsLeft;
	}

	/** 保存してある左右を読み込む。localStorage を使うので onMount から呼ぶ */
	load() {
		this.#sideAStart.load();
		this.#manualChangeCount.load();
	}

	changeEnds() {
		this.#manualChangeCount.current += 1;
	}
}
