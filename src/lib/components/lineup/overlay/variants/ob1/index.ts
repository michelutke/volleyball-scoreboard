import Component from './OB1CourtBoth.svelte';
import type { LineupOverlayVariant } from '../../../types.js';

export const variant: LineupOverlayVariant = {
	id: 'ob1',
	name: 'OB1 Spielfeld mit beiden Teams',
	component: Component as unknown as LineupOverlayVariant['component']
};
