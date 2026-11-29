import Component from './DefaultInput.svelte';
import type { LineupInputVariant } from '../../../types.js';

export const variant: LineupInputVariant = {
	id: 'default',
	name: 'Standard',
	hasPositions: true,
	component: Component as unknown as LineupInputVariant['component']
};
