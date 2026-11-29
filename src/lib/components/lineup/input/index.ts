import type { LineupInputVariant } from '../types.js';

const modules = import.meta.glob<{ variant: LineupInputVariant }>('./variants/*/index.ts', { eager: true });

/** Every variant found in variants/<id>/, the default first, then by id. */
export const LINEUP_INPUT_VARIANTS: LineupInputVariant[] = Object.values(modules)
	.map((m) => m.variant)
	.sort((a, b) => (a.id === 'default' ? -1 : b.id === 'default' ? 1 : a.id.localeCompare(b.id)));
