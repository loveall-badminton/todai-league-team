import { describe, expect, it } from 'vitest';
import * as v from 'valibot';
import { updateTieFormFields } from './tieFormSchema';

const schema = v.object(updateTieFormFields);

const baseInput = {
	tieCode: 'A-1'
};

describe('update tie form schema', () => {
	it('keeps multiple assigned team ids submitted as an array', () => {
		const result = v.parse(schema, {
			...baseInput,
			assignedTeamIds: ['team-a', 'team-b']
		});

		expect(result.assignedTeamIds).toEqual(['team-a', 'team-b']);
	});

	it('leaves assignments undefined when nothing is selected', () => {
		const result = v.parse(schema, baseInput);

		expect(result.assignedTeamIds).toBeUndefined();
	});

	it('rejects a bare string because remote forms always submit an array', () => {
		expect(v.safeParse(schema, { ...baseInput, assignedTeamIds: 'team-a' }).success).toBe(false);
	});
});
