import { defineMachine, type Transitions } from '#lib/stateMachine/machine.ts';

/** 審判チームの割り当て(officiating_assignments.status)が取りうる値。DB スキーマはここから import する */
export const OFFICIATING_ASSIGNMENT_STATUSES = [
	'scheduled',
	'confirmed',
	'changed',
	'cancelled'
] as const;

export type OfficiatingAssignmentStatus = (typeof OFFICIATING_ASSIGNMENT_STATUSES)[number];

/** reassign: 担当チームかメモが変わった / confirm: 担当が引き受けた / cancel: 割り当てをやめた */
export type OfficiatingEvent = 'reassign' | 'confirm' | 'cancel';

/** 引き受けたあとで変わったときだけ「変更あり」にする。引き受ける前の変更は予定のまま */
export const officiatingMachine = defineMachine('officiating', {
	scheduled: { reassign: 'scheduled', confirm: 'confirmed', cancel: 'cancelled' },
	confirmed: { reassign: 'changed', confirm: 'confirmed', cancel: 'cancelled' },
	changed: { reassign: 'changed', confirm: 'confirmed', cancel: 'cancelled' },
	cancelled: { reassign: 'scheduled' }
} satisfies Transitions<OfficiatingAssignmentStatus, OfficiatingEvent>);
