import { PUBLIC_API_BASE_URL } from '$app/env/public';
import { auth } from '#lib/firebase';

export interface BackendBadgeStyle {
	level: number;
	kind: 'rich' | 'charm';
	tierName: string;
	tierSubtitle: string;
	emblemVariant: string;
	bgFrom: string;
	bgVia: string;
	bgTo: string;
	textColor: string;
	borderColor: string;
	glowColor: string;
	isGradient: boolean;
	isAnimated: boolean;
	hasGradientBorder: boolean;
	borderColors?: string[];
}

export interface LevelTierInfo {
	id: string;
	name: string;
	subtitle: string;
	minLevel: number;
	maxLevel: number;
	emblemVariant: string;
	badge: BackendBadgeStyle;
}

export interface LevelSlabItem {
	level: number;
	requiredCoins: number;
	tierName: string;
	badge: BackendBadgeStyle;
}

export interface LevelTrackProgress {
	kind: 'rich' | 'charm';
	level: number;
	maxLevel: number;
	totalCoins: number;
	currentFloor: number;
	nextTarget: number;
	remainingCoins: number;
	progressPercent: number;
	isMaxLevel: boolean;
	badge: BackendBadgeStyle;
	tiers: LevelTierInfo[];
	slabs: LevelSlabItem[];
}

export function fallbackBadgeStyle(kind: 'rich' | 'charm', rawLevel: number): BackendBadgeStyle {
	const lvl = Math.max(0, Math.min(55, Math.floor(rawLevel || 0)));
	const isAnimated = lvl >= 15;
	const hasGradientBorder = lvl >= 30;

	if (kind === 'rich') {
		if (lvl >= 51) {
			return {
				level: lvl,
				kind,
				tierName: 'Astral Monarch',
				tierSubtitle: 'Prismatic Crown',
				emblemVariant: 'astral',
				bgFrom: '#312E81',
				bgVia: '#EA580C',
				bgTo: '#FACC15',
				textColor: '#FFFFFF',
				borderColor: 'rgba(254,249,195,0.96)',
				glowColor: 'rgba(245,158,11,0.78)',
				isGradient: true,
				isAnimated,
				hasGradientBorder,
				borderColors: ['#38BDF8', '#F97316', '#FACC15', '#EF4444', '#38BDF8']
			};
		}
		if (lvl >= 44) {
			return {
				level: lvl,
				kind,
				tierName: 'Azure Emperor',
				tierSubtitle: 'Imperial Sapphire',
				emblemVariant: 'emperor',
				bgFrom: '#1E1B4B',
				bgVia: '#1D4ED8',
				bgTo: '#06B6D4',
				textColor: '#FFFFFF',
				borderColor: 'rgba(165,243,252,0.92)',
				glowColor: 'rgba(14,165,233,0.68)',
				isGradient: true,
				isAnimated,
				hasGradientBorder,
				borderColors: ['#38BDF8', '#FACC15', '#818CF8', '#22D3EE']
			};
		}
		if (lvl >= 37) {
			return {
				level: lvl,
				kind,
				tierName: 'Obsidian Crown',
				tierSubtitle: 'Black Diamond',
				emblemVariant: 'obsidian',
				bgFrom: '#0F172A',
				bgVia: '#334155',
				bgTo: '#CA8A04',
				textColor: '#FEF9C3',
				borderColor: 'rgba(253,224,71,0.9)',
				glowColor: 'rgba(202,138,4,0.62)',
				isGradient: true,
				isAnimated,
				hasGradientBorder,
				borderColors: ['#FACC15', '#94A3B8', '#FB923C', '#FEF08A']
			};
		}
		if (lvl >= 30) {
			return {
				level: lvl,
				kind,
				tierName: 'Aurelia Gold',
				tierSubtitle: '24K Sovereign',
				emblemVariant: 'gold',
				bgFrom: '#78350F',
				bgVia: '#D97706',
				bgTo: '#FACC15',
				textColor: '#FFFFFF',
				borderColor: 'rgba(254,240,138,0.9)',
				glowColor: 'rgba(234,179,8,0.62)',
				isGradient: true,
				isAnimated,
				hasGradientBorder,
				borderColors: ['#FDE047', '#F97316', '#38BDF8', '#FACC15']
			};
		}
		if (lvl >= 26) {
			return {
				level: lvl,
				kind,
				tierName: 'Crimson Crest',
				tierSubtitle: 'Scarlet Flame',
				emblemVariant: 'crimson',
				bgFrom: '#DC2626',
				bgVia: '#E11D48',
				bgTo: '#B91C1C',
				textColor: '#FFFFFF',
				borderColor: 'rgba(254,202,202,0.78)',
				glowColor: 'rgba(220,38,38,0.55)',
				isGradient: false,
				isAnimated,
				hasGradientBorder
			};
		}
		if (lvl >= 21) {
			return {
				level: lvl,
				kind,
				tierName: 'Solar Blaze',
				tierSubtitle: 'Molten Amber',
				emblemVariant: 'solar',
				bgFrom: '#EA580C',
				bgVia: '#F97316',
				bgTo: '#C2410C',
				textColor: '#FFFFFF',
				borderColor: 'rgba(253,186,116,0.75)',
				glowColor: 'rgba(249,115,22,0.52)',
				isGradient: false,
				isAnimated,
				hasGradientBorder
			};
		}
		if (lvl >= 15) {
			return {
				level: lvl,
				kind,
				tierName: 'Cobalt Surge',
				tierSubtitle: 'Royal Sapphire',
				emblemVariant: 'cobalt',
				bgFrom: '#1D4ED8',
				bgVia: '#2563EB',
				bgTo: '#1E40AF',
				textColor: '#FFFFFF',
				borderColor: 'rgba(147,197,253,0.72)',
				glowColor: 'rgba(37,99,235,0.48)',
				isGradient: false,
				isAnimated,
				hasGradientBorder
			};
		}
		if (lvl >= 11) {
			return {
				level: lvl,
				kind,
				tierName: 'Sky Horizon',
				tierSubtitle: 'Cerulean Crest',
				emblemVariant: 'sky',
				bgFrom: '#0284C7',
				bgVia: '#0284C7',
				bgTo: '#0284C7',
				textColor: '#FFFFFF',
				borderColor: 'rgba(125,211,252,0.6)',
				glowColor: 'rgba(14,165,233,0.38)',
				isGradient: false,
				isAnimated: false,
				hasGradientBorder: false
			};
		}
		if (lvl >= 6) {
			return {
				level: lvl,
				kind,
				tierName: 'Glacier Alloy',
				tierSubtitle: 'Frosted Sterling',
				emblemVariant: 'silver',
				bgFrom: '#526D82',
				bgVia: '#526D82',
				bgTo: '#526D82',
				textColor: '#FFFFFF',
				borderColor: 'rgba(226,232,240,0.55)',
				glowColor: 'rgba(148,163,184,0.34)',
				isGradient: false,
				isAnimated: false,
				hasGradientBorder: false
			};
		}
		if (lvl >= 1) {
			return {
				level: lvl,
				kind,
				tierName: 'Amber Forge',
				tierSubtitle: 'Burnished Bronze',
				emblemVariant: 'bronze',
				bgFrom: '#9A5B32',
				bgVia: '#9A5B32',
				bgTo: '#9A5B32',
				textColor: '#FFFFFF',
				borderColor: 'rgba(253,186,116,0.5)',
				glowColor: 'rgba(180,83,9,0.3)',
				isGradient: false,
				isAnimated: false,
				hasGradientBorder: false
			};
		}
		return {
			level: 0,
			kind,
			tierName: 'Steel Spark',
			tierSubtitle: 'Brushed Slate',
			emblemVariant: 'slate',
			bgFrom: '#475569',
			bgVia: '#475569',
			bgTo: '#475569',
			textColor: '#F8FAFC',
			borderColor: 'rgba(203,213,225,0.38)',
			glowColor: 'rgba(100,116,139,0.22)',
			isGradient: false,
			isAnimated: false,
			hasGradientBorder: false
		};
	}

	// Charm Palette (0..55)
	if (lvl >= 51) {
		return {
			level: lvl,
			kind,
			tierName: 'Celestial Goddess',
			tierSubtitle: 'Holographic Opal',
			emblemVariant: 'goddess',
			bgFrom: '#6D28D9',
			bgVia: '#EC4899',
			bgTo: '#38BDF8',
			textColor: '#FFFFFF',
			borderColor: 'rgba(255,255,255,0.98)',
			glowColor: 'rgba(236,72,153,0.78)',
			isGradient: true,
			isAnimated,
			hasGradientBorder,
			borderColors: ['#F472B6', '#38BDF8', '#C084FC', '#FDBA74', '#F472B6']
		};
	}
	if (lvl >= 44) {
		return {
			level: lvl,
			kind,
			tierName: 'Platinum Tiara',
			tierSubtitle: 'Starlight Platinum',
			emblemVariant: 'platinum',
			bgFrom: '#334155',
			bgVia: '#94A3B8',
			bgTo: '#FBCFE8',
			textColor: '#0F172A',
			borderColor: 'rgba(255,255,255,0.95)',
			glowColor: 'rgba(244,114,182,0.68)',
			isGradient: true,
			isAnimated,
			hasGradientBorder,
			borderColors: ['#F9A8D4', '#67E8F9', '#E2E8F0', '#C084FC']
		};
	}
	if (lvl >= 37) {
		return {
			level: lvl,
			kind,
			tierName: 'Scarlet Queen',
			tierSubtitle: 'Empress Ruby',
			emblemVariant: 'empress',
			bgFrom: '#881337',
			bgVia: '#BE123C',
			bgTo: '#F59E0B',
			textColor: '#FFFFFF',
			borderColor: 'rgba(254,205,211,0.92)',
			glowColor: 'rgba(225,29,72,0.66)',
			isGradient: true,
			isAnimated,
			hasGradientBorder,
			borderColors: ['#FB7185', '#FACC15', '#E879F9', '#FDA4AF']
		};
	}
	if (lvl >= 30) {
		return {
			level: lvl,
			kind,
			tierName: 'Rose Aurelia',
			tierSubtitle: 'Champagne Rose Gold',
			emblemVariant: 'rosegold',
			bgFrom: '#9F1239',
			bgVia: '#E11D48',
			bgTo: '#FDBA74',
			textColor: '#FFFFFF',
			borderColor: 'rgba(254,215,170,0.9)',
			glowColor: 'rgba(244,63,94,0.62)',
			isGradient: true,
			isAnimated,
			hasGradientBorder,
			borderColors: ['#FDBA74', '#F472B6', '#C084FC', '#FED7AA']
		};
	}
	if (lvl >= 26) {
		return {
			level: lvl,
			kind,
			tierName: 'Orchid Crown',
			tierSubtitle: 'Amethyst Bloom',
			emblemVariant: 'orchid',
			bgFrom: '#A21CAF',
			bgVia: '#C026D3',
			bgTo: '#86198F',
			textColor: '#FFFFFF',
			borderColor: 'rgba(245,208,254,0.8)',
			glowColor: 'rgba(192,38,211,0.56)',
			isGradient: false,
			isAnimated,
			hasGradientBorder
		};
	}
	if (lvl >= 21) {
		return {
			level: lvl,
			kind,
			tierName: 'Mystic Iris',
			tierSubtitle: 'Royal Lavender',
			emblemVariant: 'iris',
			bgFrom: '#7C3AED',
			bgVia: '#9333EA',
			bgTo: '#6D28D9',
			textColor: '#FFFFFF',
			borderColor: 'rgba(221,214,254,0.78)',
			glowColor: 'rgba(124,58,237,0.54)',
			isGradient: false,
			isAnimated,
			hasGradientBorder
		};
	}
	if (lvl >= 15) {
		return {
			level: lvl,
			kind,
			tierName: 'Velvet Rose',
			tierSubtitle: 'Vibrant Pink',
			emblemVariant: 'velvet',
			bgFrom: '#DB2777',
			bgVia: '#EC4899',
			bgTo: '#BE185D',
			textColor: '#FFFFFF',
			borderColor: 'rgba(244,114,182,0.74)',
			glowColor: 'rgba(219,39,119,0.5)',
			isGradient: false,
			isAnimated,
			hasGradientBorder
		};
	}
	if (lvl >= 11) {
		return {
			level: lvl,
			kind,
			tierName: 'Aqua Mist',
			tierSubtitle: 'Crystal Cyan',
			emblemVariant: 'aqua',
			bgFrom: '#0891B2',
			bgVia: '#0891B2',
			bgTo: '#0891B2',
			textColor: '#FFFFFF',
			borderColor: 'rgba(165,243,252,0.64)',
			glowColor: 'rgba(6,182,212,0.4)',
			isGradient: false,
			isAnimated: false,
			hasGradientBorder: false
		};
	}
	if (lvl >= 6) {
		return {
			level: lvl,
			kind,
			tierName: 'Peach Nectar',
			tierSubtitle: 'Coral Glow',
			emblemVariant: 'peach',
			bgFrom: '#FB7185',
			bgVia: '#FB7185',
			bgTo: '#FB7185',
			textColor: '#FFFFFF',
			borderColor: 'rgba(254,205,211,0.62)',
			glowColor: 'rgba(251,113,133,0.38)',
			isGradient: false,
			isAnimated: false,
			hasGradientBorder: false
		};
	}
	if (lvl >= 1) {
		return {
			level: lvl,
			kind,
			tierName: 'Petal Blush',
			tierSubtitle: 'Soft Pink',
			emblemVariant: 'petal',
			bgFrom: '#EC4899',
			bgVia: '#EC4899',
			bgTo: '#EC4899',
			textColor: '#FFFFFF',
			borderColor: 'rgba(251,207,232,0.58)',
			glowColor: 'rgba(236,72,153,0.34)',
			isGradient: false,
			isAnimated: false,
			hasGradientBorder: false
		};
	}
	return {
		level: 0,
		kind,
		tierName: 'Pearl Mist',
		tierSubtitle: 'Soft Blush',
		emblemVariant: 'pearl',
		bgFrom: '#9D5C7A',
		bgVia: '#9D5C7A',
		bgTo: '#9D5C7A',
		textColor: '#FFFFFF',
		borderColor: 'rgba(249,168,212,0.42)',
		glowColor: 'rgba(219,39,119,0.22)',
		isGradient: false,
		isAnimated: false,
		hasGradientBorder: false
	};
}

let cachedRichProgress = $state<LevelTrackProgress | null>(null);
let cachedCharmProgress = $state<LevelTrackProgress | null>(null);
let inflightPromise: Promise<{
	rich: LevelTrackProgress | null;
	charm: LevelTrackProgress | null;
}> | null = null;

export async function fetchUserLevelDetails(force = false): Promise<{
	rich: LevelTrackProgress | null;
	charm: LevelTrackProgress | null;
}> {
	if (!force && cachedRichProgress && cachedCharmProgress) {
		return { rich: cachedRichProgress, charm: cachedCharmProgress };
	}
	if (inflightPromise) return inflightPromise;

	const currentUser = auth.currentUser;
	if (!currentUser) return { rich: null, charm: null };

	inflightPromise = (async () => {
		try {
			const idToken = await currentUser.getIdToken();
			const res = await fetch(`${PUBLIC_API_BASE_URL}/user/levels`, {
				headers: { Authorization: `Bearer ${idToken}` }
			});
			if (!res.ok) return { rich: cachedRichProgress, charm: cachedCharmProgress };
			const data = await res.json();
			if (data?.rich) cachedRichProgress = data.rich as LevelTrackProgress;
			if (data?.charm) cachedCharmProgress = data.charm as LevelTrackProgress;
			return { rich: cachedRichProgress, charm: cachedCharmProgress };
		} catch {
			return { rich: cachedRichProgress, charm: cachedCharmProgress };
		} finally {
			inflightPromise = null;
		}
	})();

	return inflightPromise;
}

export async function syncBackendBadgeStyles(force = false): Promise<void> {
	await fetchUserLevelDetails(force);
}

export function resolveBadgeStyle(
	kind: 'rich' | 'charm',
	level: number,
	explicitStyle?: BackendBadgeStyle | null
): BackendBadgeStyle {
	if (explicitStyle && explicitStyle.level === level) {
		return explicitStyle;
	}
	if (kind === 'rich' && cachedRichProgress) {
		const slabMatch = cachedRichProgress.slabs?.find((s) => s.level === level);
		if (slabMatch) return slabMatch.badge;
		if (cachedRichProgress.badge.level === level) return cachedRichProgress.badge;
	}
	if (kind === 'charm' && cachedCharmProgress) {
		const slabMatch = cachedCharmProgress.slabs?.find((s) => s.level === level);
		if (slabMatch) return slabMatch.badge;
		if (cachedCharmProgress.badge.level === level) return cachedCharmProgress.badge;
	}
	return fallbackBadgeStyle(kind, level);
}
