/**
 * The variant to render. The URL parameter only counts in dev; everywhere else, and for an
 * unknown id, the default variant (or the first one) is used.
 */
export function pickVariant<T extends { id: string }>(list: T[], requested: string | null, isDev: boolean): T {
	const fallback = list.find((v) => v.id === 'default') ?? list[0];
	if (!isDev || !requested) return fallback;
	return list.find((v) => v.id === requested.toLowerCase()) ?? fallback;
}

/** Reports a variant that threw while rendering. The variant disappears, scoring keeps running. */
export function logVariantError(kind: string, variantId: string, error: unknown): void {
	console.error(`[lineup] ${kind} variant ${variantId} failed to render:`, error);
}
