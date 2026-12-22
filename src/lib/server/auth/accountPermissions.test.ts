import { describe, expect, it } from 'vitest';
import { accountPermissionsChanged } from './accountPermissions';

describe('accountPermissionsChanged', () => {
	it('is false when account type and team are unchanged', () => {
		expect(
			accountPermissionsChanged(
				{ accountType: 'team', teamId: 't1' },
				{ accountType: 'team', teamId: 't1' }
			)
		).toBe(false);
	});

	it('is true when the account type changes', () => {
		expect(
			accountPermissionsChanged(
				{ accountType: 'team', teamId: 't1' },
				{ accountType: 'participant', teamId: null }
			)
		).toBe(true);
	});

	it('is true when the team changes', () => {
		expect(
			accountPermissionsChanged(
				{ accountType: 'team', teamId: 't1' },
				{ accountType: 'team', teamId: 't2' }
			)
		).toBe(true);
	});

	it('is true when there was no profile before', () => {
		expect(accountPermissionsChanged(null, { accountType: 'participant', teamId: null })).toBe(
			true
		);
	});
});
