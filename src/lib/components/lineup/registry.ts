/** The input variant used in production: tap the court (positions I to VI). */
export const SHIPPED_INPUT_VARIANT = 'b1';
/** The overlay variant used in production: both teams on a court below the scoreboard. */
export const SHIPPED_OVERLAY_VARIANT = 'ob1';

/**
 * The variant to render. The URL parameter only counts in dev; everywhere else, and for an
 * unknown id, the preferred variant is used, then the default one, then the first one.
 */
export function pickVariant<T extends { id: string }>(
	list: T[],
	requested: string | null,
	isDev: boolean,
	preferredId = 'default'
): T {
	const fallback = list.find((v) => v.id === preferredId) ?? list.find((v) => v.id === 'default') ?? list[0];
	if (!isDev || !requested) return fallback;
	return list.find((v) => v.id === requested.toLowerCase()) ?? fallback;
}

/** Reports a variant that threw while rendering. The variant disappears, scoring keeps running. */
export function logVariantError(kind: string, variantId: string, error: unknown): void {
	console.error(`[lineup] ${kind} variant ${variantId} failed to render:`, error);
}
