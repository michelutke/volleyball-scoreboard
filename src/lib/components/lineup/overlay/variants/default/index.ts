import Component from './DefaultOverlay.svelte';
import type { LineupOverlayVariant } from '../../../types.js';

export const variant: LineupOverlayVariant = {
	id: 'default',
	name: 'Liste unter dem Bug',
	component: Component as unknown as LineupOverlayVariant['component']
};
