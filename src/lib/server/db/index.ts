import { drizzle } from 'drizzle-orm/d1';
import { withBusyRetry } from './busyRetry';
import * as schema from './schema';

// database is locked(SQLITE_BUSY)で断られた問い合わせは、少し待って送り直す(busyRetry.ts)
export const getDb = (d1: D1Database) => drizzle(withBusyRetry(d1), { schema });
