import type { User, Session } from 'better-auth';
import type { AuthProfile } from '#lib/server/auth/access.ts';
import { createAuth } from '#lib/server/auth.ts';
import '@total-typescript/ts-reset';

// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
declare global {
	namespace App {
		interface Locals {
			user?: User;
			session?: Session;
			authProfile?: AuthProfile;
			auth: ReturnType<typeof createAuth>;
		}

		// interface Error {}
		// interface PageData {}
		// interface PageState {}
	}

	interface Window {
		/** src/app.html が記録する、hydration 前に入力された値(preHydrationInput.ts) */
		__preHydrationInput?: import('#lib/utils/preHydrationInput.ts').PreHydrationInput;
	}
}

export {};
