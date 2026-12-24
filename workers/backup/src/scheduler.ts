import { DurableObject } from 'cloudflare:workers';
import { generateEmergencyBackup, type BackupResult } from './backup';
import { readChangeMarker } from './snapshot';
import type { Env } from './types';

/**
 * 緊急パケットを作るのは、何かが変わったときだけにする。
 *
 * アプリは試合の終了や対戦の確定などの節目に POST /backup-request で知らせてくる。知らせが来たら
 * DEBOUNCE_MS 後に1回だけ作り、その間に来た知らせはまとめる。大会が動いている間でも作るのは
 * 数分に1回までで、大会のない日は D1 を読まない。
 *
 * 知らせが届かなかったときのために、cron(30分ごと)が安い目印(readChangeMarker)を見て、前回の
 * 生成から変わっていれば作る。生成はすべてこのオブジェクト(1つだけ)を通すので、重ならない。
 */
export const DEBOUNCE_MS = 2 * 60 * 1000;

/** 安全網の見回り。cloudflare.config.ts の triggers と同じ値 */
export const SAFETY_NET_CRON = '*/30 * * * *';

const MARKER_KEY = 'marker';
const LAST_RESULT_KEY = 'lastResult';

export interface SchedulerStatus {
	/** 次に作る予定の時刻(ms)。予定がなければ null */
	pendingAt: number | null;
	lastResult: BackupResult | null;
}

export class BackupScheduler extends DurableObject<Env> {
	/** 変わったと知らされた。まだ予定がなければ DEBOUNCE_MS 後に作る */
	async request(): Promise<number> {
		const pending = await this.ctx.storage.getAlarm();
		if (pending !== null) return pending;
		const at = Date.now() + DEBOUNCE_MS;
		await this.ctx.storage.setAlarm(at);
		return at;
	}

	/** cron の見回り。前回の生成から目印が変わっていれば作る予定を入れる */
	async checkForChanges(): Promise<boolean> {
		const marker = await readChangeMarker(this.env.DB);
		if (marker === (await this.ctx.storage.get<string>(MARKER_KEY))) return false;
		await this.request();
		return true;
	}

	/** 管理画面の「今すぐ生成」。PDF も作る */
	async generateNow(): Promise<BackupResult> {
		return this.generate({ withPdf: true });
	}

	async status(): Promise<SchedulerStatus> {
		return {
			pendingAt: await this.ctx.storage.getAlarm(),
			lastResult: (await this.ctx.storage.get<BackupResult>(LAST_RESULT_KEY)) ?? null
		};
	}

	/** 予定の時刻になった。失敗したら投げて、Durable Object のアラームに再試行させる */
	async alarm(): Promise<void> {
		await this.generate({ withPdf: false });
	}

	private async generate(options: { withPdf: boolean }): Promise<BackupResult> {
		// 目印は生成の前に読む。生成中に変わった分は、次の見回りで拾える
		const marker = await readChangeMarker(this.env.DB);
		const result = await generateEmergencyBackup(this.env, options);
		await this.ctx.storage.put({ [MARKER_KEY]: marker, [LAST_RESULT_KEY]: result });
		return result;
	}
}
