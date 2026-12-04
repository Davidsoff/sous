// See https://svelte.dev/docs/kit/types#app.d.ts
import type { User } from '#lib/server/auth.ts';
import type { AppContext } from '#lib/server/context.ts';

declare global {
	namespace App {
		interface Locals {
			user: User;
			app: AppContext;
		}
	}
	namespace NodeJS {
		interface Process {
			on(event: 'sveltekit:shutdown', listener: (reason: string) => void): this;
		}
	}
}

export {};
