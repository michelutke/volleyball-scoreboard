import { describe, it, expect, vi, beforeEach } from 'vitest';

const kc = vi.hoisted(() => {
	class UserExistsError extends Error {}
	return {
		UserExistsError,
		getUserByEmail: vi.fn(),
		getUserByUsername: vi.fn(),
		createUser: vi.fn(),
		createOrganization: vi.fn(),
		deleteOrganization: vi.fn(),
		addToOrg: vi.fn(),
		assignAdminRole: vi.fn(),
		setUserPassword: vi.fn(),
		deleteUser: vi.fn()
	};
});

vi.mock('$lib/server/keycloak-admin', () => kc);
vi.mock('$lib/server/stripe', () => ({ getStripe: vi.fn() }));
vi.mock('$lib/server/db', () => ({
	db: { insert: () => ({ values: () => ({ onConflictDoNothing: async () => undefined }) }), delete: () => ({ where: async () => undefined }) }
}));
vi.mock('$lib/server/db/schema', () => ({ settings: { orgId: 'org_id' } }));
vi.mock('$env/dynamic/private', () => ({ env: {} }));
vi.mock('$lib/server/rate-limit', () => ({ isRateLimited: () => false }));
vi.mock('$lib/server/overlay-slug', () => ({ pickFreeSlug: async () => 'slug' }));

const { actions } = await import('./+page.server');

type ActionEvent = Parameters<typeof actions.default>[0];

function signup(username: string, password: string) {
	const body = new URLSearchParams({
		email: 'race@example.com',
		firstName: 'Race',
		lastName: 'Test',
		username,
		password,
		confirmPassword: password
	});
	const request = new Request('https://scorely.ch/signup', { method: 'POST', body });
	return actions.default({
		request,
		getClientAddress: () => '127.0.0.1',
		url: new URL('https://scorely.ch/signup')
	} as unknown as ActionEvent);
}

function statusOf(result: unknown): number {
	return (result as { status?: number }).status ?? 200;
}

describe('signup action', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		kc.getUserByEmail.mockResolvedValue(null);
		kc.getUserByUsername.mockResolvedValue(null);
		kc.createOrganization.mockResolvedValue('kc-org');
	});

	it('test_signup_createUserConflict_returns409', async () => {
		kc.createUser.mockRejectedValue(new kc.UserExistsError());
		expect(statusOf(await signup('racer', 'password-b'))).toBe(409);
	});

	it('test_signup_createUserConflict_neverTouchesTheExistingAccount', async () => {
		kc.createUser.mockRejectedValue(new kc.UserExistsError());
		await signup('racer', 'password-b');
		expect(kc.setUserPassword).not.toHaveBeenCalled();
		expect(kc.createOrganization).not.toHaveBeenCalled();
		expect(kc.addToOrg).not.toHaveBeenCalled();
		expect(kc.assignAdminRole).not.toHaveBeenCalled();
		expect(kc.deleteUser).not.toHaveBeenCalled();
	});

	it('test_signup_concurrentSameEmail_oneSucceedsOneConflicts', async () => {
		kc.createUser.mockResolvedValueOnce('user-a').mockRejectedValueOnce(new kc.UserExistsError());

		const results = await Promise.all([signup('racer-a', 'password-a'), signup('racer-b', 'password-b')]);

		expect(results.map(statusOf).sort()).toEqual([200, 409]);
		expect(kc.setUserPassword).toHaveBeenCalledTimes(1);
		expect(kc.setUserPassword).toHaveBeenCalledWith('user-a', 'password-a');
	});

	it('test_signup_provisioningFailsAfterCreate_deletesOnlyOwnUser', async () => {
		kc.createUser.mockResolvedValue('user-a');
		kc.assignAdminRole.mockRejectedValue(new Error('keycloak down'));
		vi.spyOn(console, 'error').mockImplementation(() => undefined);

		expect(statusOf(await signup('racer', 'password-a'))).toBe(500);
		expect(kc.deleteUser).toHaveBeenCalledWith('user-a');
		expect(kc.deleteOrganization).toHaveBeenCalledWith('kc-org');
	});
});
