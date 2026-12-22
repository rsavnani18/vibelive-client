import { readFileSync } from 'node:fs';
import tailwindcss from '@tailwindcss/vite';
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig, loadEnv } from 'vite';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf-8'));

export default defineConfig(({ mode }) => {
	const env = loadEnv(mode, process.cwd(), '');
	const rawAppMode = (process.env.PUBLIC_APP_MODE || env.PUBLIC_APP_MODE || 'production')
		.trim()
		.toLowerCase();
	const appMode = rawAppMode === 'debug' ? 'debug' : 'production';
	const isDebug = appMode === 'debug';

	return {
		server: {
			allowedHosts: ['.trycloudflare.com']
		},
		preview: {
			allowedHosts: ['.trycloudflare.com']
		},
		define: {
			__APP_VERSION__: JSON.stringify(pkg.version || '0.0.1'),
			__APP_MODE__: JSON.stringify(appMode),
			__DEBUG_API_BASE_URL__: JSON.stringify(
				isDebug ? (process.env.PUBLIC_API_BASE_URL || env.PUBLIC_API_BASE_URL || '').trim() : ''
			),
			__DEBUG_GAMES_API_BASE_URL__: JSON.stringify(
				isDebug
					? (
							process.env.PUBLIC_GAMES_API_BASE_URL ||
							env.PUBLIC_GAMES_API_BASE_URL ||
							''
						).trim()
					: ''
			),
			__DEBUG_IMAGEKIT_PUBLIC_KEY__: JSON.stringify(
				isDebug
					? (process.env.PUBLIC_IMAGEKIT_PUBLIC_KEY || env.PUBLIC_IMAGEKIT_PUBLIC_KEY || '').trim()
					: ''
			),
			__DEBUG_ZEGO_APP_ID__: JSON.stringify(
				isDebug ? (process.env.PUBLIC_ZEGO_APP_ID || env.PUBLIC_ZEGO_APP_ID || '').trim() : ''
			),
			__DEBUG_ZEGO_SERVER_URL__: JSON.stringify(
				isDebug
					? (process.env.PUBLIC_ZEGO_SERVER_URL || env.PUBLIC_ZEGO_SERVER_URL || '').trim()
					: ''
			)
		},
		plugins: [
			tailwindcss(),
			sveltekit({
				compilerOptions: {
					runes: ({ filename }) =>
						filename.split(/[/\\]/).includes('node_modules') ? undefined : true
				},
				adapter: adapter({
					pages: 'build',
					assets: 'build',
					fallback: 'index.html',
					precompress: false
				})
			})
		]
	};
});
