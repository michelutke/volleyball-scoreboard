import Component from './DefaultCarry.svelte';
import type { LineupCarryVariant } from '../../../types.js';

export const variant: LineupCarryVariant = {
	id: 'default',
	name: 'Manuell',
	component: Component as unknown as LineupCarryVariant['component']
};
