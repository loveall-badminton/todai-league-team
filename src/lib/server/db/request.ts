import { error } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { getDb } from './client';

export function getRequestDb() {
	if (!env.DB) {
		error(500, 'D1 binding DB is not available');
	}
	return getDb(env.DB);
}
