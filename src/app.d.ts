// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
declare global {
	const __APP_VERSION__: string;
	const __APP_MODE__: 'debug' | 'production';
	const __DEBUG_API_BASE_URL__: string;
	const __DEBUG_GAMES_API_BASE_URL__: string;
	const __DEBUG_IMAGEKIT_PUBLIC_KEY__: string;
	const __DEBUG_ZEGO_APP_ID__: string;
	const __DEBUG_ZEGO_SERVER_URL__: string;

	namespace App {
		// interface Error {}
		// interface Locals {}
		// interface PageData {}
		// interface PageState {}
		// interface Platform {}
	}
}

export {};
