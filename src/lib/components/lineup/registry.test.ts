import { describe, it, expect } from 'vitest';
import { logVariantError, pickVariant } from './registry.js';
import { vi } from 'vitest';
import { LINEUP_INPUT_VARIANTS } from './input/index.js';
import { LINEUP_CARRY_VARIANTS } from './carry/index.js';
import { LINEUP_OVERLAY_VARIANTS } from './overlay/index.js';

const registries = {
	input: LINEUP_INPUT_VARIANTS,
	carry: LINEUP_CARRY_VARIANTS,
	overlay: LINEUP_OVERLAY_VARIANTS
};

describe.each(Object.entries(registries))('%s variant registry', (_kind, list) => {
	it('has unique ids', () => {
		const ids = list.map((v) => v.id);
		expect(new Set(ids).size).toBe(ids.length);
	});

	it('contains the default variant and lists it first', () => {
		expect(list.some((v) => v.id === 'default')).toBe(true);
		expect(list[0].id).toBe('default');
	});

	it('gives every variant a name and a component', () => {
		for (const variant of list) {
			expect(variant.name).not.toBe('');
			expect(variant.component).toBeTruthy();
		}
	});
});

describe('variant ids', () => {
	const modules = import.meta.glob<{ variant: { id: string } }>('./*/variants/*/index.ts', { eager: true });

	it('finds the variants of all three kinds', () => {
		const kinds = new Set(Object.keys(modules).map((path) => path.split('/')[1]));
		expect([...kinds].sort()).toEqual(['carry', 'input', 'overlay']);
	});

	it.each(Object.entries(modules))('%s has a lower case id equal to its folder name', (path, module) => {
		const folder = path.split('/')[3];
		expect(module.variant.id).toBe(folder);
		expect(module.variant.id).toBe(module.variant.id.toLowerCase());
	});
});

describe('logVariantError', () => {
	it('logs exactly once with the kind and id of the variant', () => {
		const error = vi.spyOn(console, 'error').mockImplementation(() => {});
		logVariantError('overlay', 'oa1', new Error('boom'));
		expect(error).toHaveBeenCalledTimes(1);
		expect(error.mock.calls[0][0]).toBe('[lineup] overlay variant oa1 failed to render:');
		error.mockRestore();
	});
});

describe('pickVariant', () => {
	const list = [{ id: 'default' }, { id: 'a1' }, { id: 'b2' }];

	it('ignores the parameter when not in dev', () => {
		expect(pickVariant(list, 'a1', false).id).toBe('default');
	});

	it('picks the requested variant in dev, case insensitive', () => {
		expect(pickVariant(list, 'B2', true).id).toBe('b2');
	});

	it('falls back to the default for an unknown id or no parameter', () => {
		expect(pickVariant(list, 'zz', true).id).toBe('default');
		expect(pickVariant(list, null, true).id).toBe('default');
	});

	it('uses the first entry when there is no default', () => {
		expect(pickVariant([{ id: 'x' }, { id: 'y' }], null, true).id).toBe('x');
	});
});
