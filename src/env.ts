import { defineEnvVars } from '@sveltejs/kit/env';

export const variables = defineEnvVars({
	PUBLIC_API_BASE_URL: { public: true, static: true },
	PUBLIC_IMAGEKIT_PUBLIC_KEY: { public: true, static: true },
	PUBLIC_FIREBASE_API_KEY: { public: true, static: true },
	PUBLIC_FIREBASE_AUTH_DOMAIN: { public: true, static: true },
	PUBLIC_FIREBASE_DATABASE_URL: { public: true, static: true },
	PUBLIC_FIREBASE_PROJECT_ID: { public: true, static: true },
	PUBLIC_FIREBASE_STORAGE_BUCKET: { public: true, static: true },
	PUBLIC_FIREBASE_MESSAGING_SENDER_ID: { public: true, static: true },
	PUBLIC_FIREBASE_APP_ID: { public: true, static: true },
	PUBLIC_FIREBASE_VAPID_KEY: { public: true, static: true }
});
