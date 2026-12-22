import * as v from 'valibot';

export const updateTieFormFields = {
	scheduledStartAt: v.optional(v.string()),
	venue: v.optional(v.string()),
	courtBlockCode: v.optional(v.string()),
	lineupDueAt: v.optional(v.string()),
	operationNote: v.optional(v.string()),
	scheduleChanged: v.optional(v.string()),
	// SvelteKit 3 の remote form は field.as('select multiple') の name(`assignedTeamIds[]/...`)でしか
	// 受け付けないので、値は常に配列で届く。何も選ばなければ項目ごと無い。
	assignedTeamIds: v.optional(v.array(v.string())),
	officiatingNote: v.optional(v.string())
} as const;
