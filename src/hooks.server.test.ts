import { describe, it, expect, vi } from 'vitest';

const environment = vi.hoisted(() => ({ dev: false }));

vi.mock('$app/environment', () => ({
	get dev() {
		return environment.dev;
	}
}));
type Handle = (input: { event: unknown; resolve: (event: unknown) => unknown }) => unknown;
vi.mock('@sveltejs/kit/hooks', () => ({
	sequence:
		(first: Handle, second: Handle): Handle =>
		({ event, resolve }) =>
			first({ event, resolve: (next) => second({ event: next, resolve }) })
}));
vi.mock('$env/dynamic/private', () => ({ env: {} }));
vi.mock('./auth', () => ({ handle: ({ event, resolve }: { event: unknown; resolve: (e: unknown) => unknown }) => resolve(event) }));
vi.mock('$lib/server/keycloak-admin', () => ({
	bootstrapKcOrgId: vi.fn(),
	ensureOrganizationMapper: vi.fn(),
	ensureDirectAccessGrants: vi.fn(),
	ensureRealmSettings: vi.fn(),
	syncClientRedirectUri: vi.fn()
}));
vi.mock('$lib/server/lineup-schema.js', () => ({ ensureLineupSchema: vi.fn() }));
vi.mock('$lib/server/overlay-token-schema.js', () => ({ ensureOverlayTokenSchema: vi.fn() }));
vi.mock('$lib/server/billing', () => ({ getBillingStatus: vi.fn() }));
vi.mock('$lib/server/rate-limit.js', () => ({ isRateLimited: () => false }));
vi.mock('$lib/server/auth-session', () => ({ clearAuthCookies: vi.fn(), sessionRejection: () => null }));

const { handle } = await import('./hooks.server.js');

type HandleInput = Parameters<typeof handle>[0];

function request(path: string) {
	const resolve = vi.fn(async () => new Response('ok'));
	const event = {
		url: new URL(`http://localhost${path}`),
		locals: { auth: async () => null },
		cookies: {},
		getClientAddress: () => '1.1.1.1'
	};
	return { resolve, run: () => handle({ event, resolve } as unknown as HandleInput) };
}

describe('hooks handle for the lineup gallery', () => {
	it('requires login for /dev/lineup when not in dev', async () => {
		environment.dev = false;
		const { resolve, run } = request('/dev/lineup');
		await expect(run()).rejects.toMatchObject({ status: 307, location: expect.stringContaining('/signin') });
		expect(resolve).not.toHaveBeenCalled();
	});

	it('serves /dev/lineup without login in dev', async () => {
		environment.dev = true;
		const { resolve, run } = request('/dev/lineup');
		const response = await run();
		expect(response.status).toBe(200);
		expect(resolve).toHaveBeenCalled();
	});

	it('still requires login for other dev paths in dev', async () => {
		environment.dev = true;
		await expect(request('/dev/other').run()).rejects.toMatchObject({ status: 307 });
	});
});
