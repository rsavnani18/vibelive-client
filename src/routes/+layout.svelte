<script lang="ts">
	import './layout.css';
	import { onMount } from 'svelte';
	import favicon from '#lib/assets/favicon.svg';
	import { initSessionTheme } from '#lib/stores/theme.svelte';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	function isEditableTarget(target: EventTarget | null): boolean {
		if (!(target instanceof HTMLElement)) return false;
		const tag = target.tagName;
		return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable;
	}

	onMount(() => {
		// Initialize session in default Light Mode on every fresh launch
		initSessionTheme();

		// 1. Disable long-press context menu (Download/Share/Copy image) except inside inputs
		const handleContextMenu = (e: MouseEvent) => {
			if (!isEditableTarget(e.target)) {
				e.preventDefault();
			}
		};

		// 2. Disable dragging images or links
		const handleDragStart = (e: DragEvent) => {
			if (e.target instanceof HTMLElement) {
				const tag = e.target.tagName;
				if (tag === 'IMG' || tag === 'A' || tag === 'SVG' || tag === 'VIDEO') {
					e.preventDefault();
				}
			}
		};

		// 3. Block multi-touch pinch-to-zoom on Android/iOS browsers & WebViews
		const handleTouchStart = (e: TouchEvent) => {
			if (e.touches.length > 1) {
				e.preventDefault();
			}
		};

		const handleTouchMove = (e: TouchEvent) => {
			if (e.touches.length > 1) {
				e.preventDefault();
			}
		};

		// 4. Block iOS Safari / WKWebView pinch gesture events
		const handleGesture = (e: Event) => {
			e.preventDefault();
		};

		// 5. Block Ctrl/Cmd + scroll wheel zoom on desktop/trackpad
		const handleWheel = (e: WheelEvent) => {
			if (e.ctrlKey || e.metaKey) {
				e.preventDefault();
			}
		};

		// 6. Block Ctrl/Cmd + (+ / - / 0) keyboard zoom shortcuts
		const handleKeyDown = (e: KeyboardEvent) => {
			if ((e.ctrlKey || e.metaKey) && ['+', '-', '=', '0'].includes(e.key)) {
				e.preventDefault();
			}
		};

		window.addEventListener('contextmenu', handleContextMenu);
		window.addEventListener('dragstart', handleDragStart);
		window.addEventListener('touchstart', handleTouchStart, { passive: false });
		window.addEventListener('touchmove', handleTouchMove, { passive: false });
		window.addEventListener('gesturestart', handleGesture, { passive: false });
		window.addEventListener('gesturechange', handleGesture, { passive: false });
		window.addEventListener('gestureend', handleGesture, { passive: false });
		window.addEventListener('wheel', handleWheel, { passive: false });
		window.addEventListener('keydown', handleKeyDown);

		return () => {
			window.removeEventListener('contextmenu', handleContextMenu);
			window.removeEventListener('dragstart', handleDragStart);
			window.removeEventListener('touchstart', handleTouchStart);
			window.removeEventListener('touchmove', handleTouchMove);
			window.removeEventListener('gesturestart', handleGesture);
			window.removeEventListener('gesturechange', handleGesture);
			window.removeEventListener('gestureend', handleGesture);
			window.removeEventListener('wheel', handleWheel);
			window.removeEventListener('keydown', handleKeyDown);
		};
	});
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<meta name="theme-color" content="#f8f5fb" />
</svelte:head>

{@render children()}
