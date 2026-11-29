import type { LineupOverlayVariant } from '../types.js';

const modules = import.meta.glob<{ variant: LineupOverlayVariant }>('./variants/*/index.ts', { eager: true });

/** Every variant found in variants/<id>/, the default first, then by id. */
export const LINEUP_OVERLAY_VARIANTS: LineupOverlayVariant[] = Object.values(modules)
	.map((m) => m.variant)
	.sort((a, b) => (a.id === 'default' ? -1 : b.id === 'default' ? 1 : a.id.localeCompare(b.id)));
