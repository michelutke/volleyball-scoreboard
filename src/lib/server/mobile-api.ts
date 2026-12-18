import { json } from '@sveltejs/kit';
import { verifyMobileToken, type MobileIdentity } from '$lib/server/mobile-auth';
import type { TokenResult } from '$lib/server/match-service';
import { matchOverlayPath } from '$lib/overlay-url';
import { getBillingStatus } from '$lib/server/billing';
import { env } from '$env/dynamic/private';

export function mobileJson(body: unknown, status = 200): Response {
	return json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

export function jpegResponse(bytes: Uint8Array<ArrayBuffer>): Response {
	return new Response(bytes, { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store' } });
}

export function unauthorized(): Response {
	return mobileJson({ error: 'Unauthorized' }, 401);
}

export function subscriptionInactive(): Response {
	return mobileJson({ error: 'Abo inaktiv' }, 402);
}

export async function authenticateMobile(request: Request): Promise<MobileIdentity | Response> {
	const auth = request.headers.get('authorization');
	if (!auth?.startsWith('Bearer ')) return unauthorized();
	const identity = await verifyMobileToken(auth.slice('Bearer '.length));
	if (!identity) return unauthorized();
	if (env.STRIPE_SECRET_KEY && (await getBillingStatus(identity.orgId)) === 'blocked') {
		return subscriptionInactive();
	}
	return identity;
}

const MAX_INT4 = 2_147_483_647;

export function notFound(): Response {
	return mobileJson({ error: 'Match not found' }, 404);
}

export function finishedConflict(): Response {
	return mobileJson({ error: 'Match is finished' }, 409);
}

/** Accepts only positive integers that fit the serial column, so bad input never reaches Postgres. */
export function parseMatchId(raw: string): number | null {
	if (!/^\d{1,10}$/.test(raw)) return null;
	const id = Number(raw);
	return id >= 1 && id <= MAX_INT4 ? id : null;
}

export interface ShareUrls {
	controlUrl: string;
	overlayUrl: string;
}

export function shareUrls(origin: string, matchId: number, token: string, overlayToken: string): ShareUrls {
	return {
		controlUrl: `${origin}/c/${token}`,
		overlayUrl: `${origin}${matchOverlayPath(matchId, overlayToken)}`
	};
}

export function shareResponse(result: TokenResult, origin: string, matchId: number): Response {
	if (result.ok) return mobileJson(shareUrls(origin, matchId, result.token, result.overlayToken));
	return result.reason === 'finished' ? finishedConflict() : notFound();
}
