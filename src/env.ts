import { defineEnvVars } from '@sveltejs/kit/env';

// どれも未設定を許す。BACKUP_* は本番で未設定のことがあり、BETTER_AUTH_SECRET の必須チェックは
// src/lib/server/hooks/auth.ts の getAuthSecret() が行う。
export const variables = defineEnvVars({
	BACKUP_WORKER_URL: { schema: (input) => input },
	BACKUP_DOWNLOAD_TOKEN: { schema: (input) => input },
	BACKUP_SECRET: { schema: (input) => input },
	BETTER_AUTH_URL: { schema: (input) => input },
	BETTER_AUTH_SECRET: { schema: (input) => input }
});
