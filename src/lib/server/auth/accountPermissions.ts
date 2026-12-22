import type { AccountType } from './accountManagement';

type PermissionShape = { accountType: AccountType; teamId: string | null };

/**
 * アカウント種別や担当チームが変わったか。変わった場合は既存セッションを失効させ、
 * 古い権限(Cookie キャッシュ上の role など)のまま操作を続けられないようにする。
 * 表示名だけの変更では大会中にログアウトさせないよう false を返す。
 */
export function accountPermissionsChanged(
	before: PermissionShape | null | undefined,
	after: PermissionShape
): boolean {
	if (!before) return true;
	return before.accountType !== after.accountType || before.teamId !== after.teamId;
}
