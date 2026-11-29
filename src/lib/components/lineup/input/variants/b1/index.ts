import Component from './B1CourtTap.svelte';
import type { LineupInputVariant } from '../../../types.js';

export const variant: LineupInputVariant = {
	id: 'b1',
	name: 'B1 Feld antippen',
	hasPositions: true,
	component: Component as unknown as LineupInputVariant['component']
};
