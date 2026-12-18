import { env } from '$env/dynamic/private';
import { db } from '$lib/server/db';
import { settings } from '$lib/server/db/schema';
import { and, eq } from 'drizzle-orm';
import { isUuid } from './validation';

export interface KcUser {
	id: string;
	email: string;
	firstName?: string;
	lastName?: string;
	enabled: boolean;
}

let tokenCache: { token: string; expiresAt: number } | null = null;

function getBaseUrl(): string {
	const url = env.KEYCLOAK_ADMIN_URL;
	if (!url) throw new Error('KEYCLOAK_ADMIN_URL not configured');
	return `${url}/admin/realms/${env.KEYCLOAK_REALM ?? 'scoring'}`;
}

function getTokenUrl(): string {
	const url = env.KEYCLOAK_ADMIN_URL;
	if (!url) throw new Error('KEYCLOAK_ADMIN_URL not configured');
	return `${url}/realms/${env.KEYCLOAK_REALM ?? 'scoring'}/protocol/openid-connect/token`;
}

export async function getAdminToken(): Promise<string> {
	if (tokenCache && Date.now() < tokenCache.expiresAt) {
		return tokenCache.token;
	}

	const secret = env.KEYCLOAK_ADMIN_CLIENT_SECRET;
	if (!secret) throw new Error('KEYCLOAK_ADMIN_CLIENT_SECRET not configured');
	const clientId = env.KEYCLOAK_ADMIN_CLIENT_ID;
	if (!clientId) throw new Error('KEYCLOAK_ADMIN_CLIENT_ID not configured');

	const res = await fetch(getTokenUrl(), {
		method: 'POST',
		headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
		body: new URLSearchParams({
			grant_type: 'client_credentials',
			client_id: clientId,
			client_secret: secret
		})
	});

	if (!res.ok) {
		throw new Error(`Failed to get admin token: ${res.status} ${res.statusText}`);
	}

	const data: { access_token: string; expires_in: number } = await res.json();
	tokenCache = {
		token: data.access_token,
		expiresAt: Date.now() + (data.expires_in - 600) * 1000 // 10min buffer
	};
	return tokenCache.token;
}

async function kcErrorBody(res: Response): Promise<string> {
	try { return await res.text(); } catch { return ''; }
}

async function kcFetch(path: string, init?: RequestInit): Promise<Response> {
	const token = await getAdminToken();
	return fetch(`${getBaseUrl()}${path}`, {
		...init,
		headers: {
			Authorization: `Bearer ${token}`,
			'Content-Type': 'application/json',
			...init?.headers
		}
	});
}

export async function listOrgMembers(kcOrgId: string): Promise<KcUser[]> {
	// The members endpoint is paginated (Keycloak default page size 10)
	const res = await kcFetch(`/organizations/${encodeURIComponent(kcOrgId)}/members?max=200`);
	if (!res.ok) {
		throw new Error(`Failed to list org members: ${res.status}`);
	}
	const users: KcUser[] = await res.json();
	return users.map((u) => ({
		id: u.id,
		email: u.email,
		firstName: u.firstName,
		lastName: u.lastName,
		enabled: u.enabled
	}));
}

export async function getUserByEmail(email: string): Promise<KcUser | null> {
	const res = await kcFetch(`/users?email=${encodeURIComponent(email)}&exact=true`);
	if (!res.ok) throw new Error(`getUserByEmail ${res.status}: ${await kcErrorBody(res)}`);
	const users: KcUser[] = await res.json();
	return users[0] ?? null;
}

export async function getUserByUsername(username: string): Promise<KcUser | null> {
	const res = await kcFetch(`/users?username=${encodeURIComponent(username)}&exact=true`);
	if (!res.ok) throw new Error(`getUserByUsername ${res.status}: ${await kcErrorBody(res)}`);
	const users: KcUser[] = await res.json();
	return users[0] ?? null;
}

/** Keycloak refused to create the user because the email or username is already taken. */
export class UserExistsError extends Error {
	constructor() {
		super('User with this email or username already exists');
		this.name = 'UserExistsError';
	}
}

/**
 * Creates a Keycloak user and returns the new id. Throws `UserExistsError` when the email or
 * username is taken: callers must never treat someone else's account as the one they created.
 */
export async function createUser(
	email: string,
	opts?: { firstName?: string; lastName?: string; username?: string }
): Promise<string> {
	const res = await kcFetch('/users', {
		method: 'POST',
		body: JSON.stringify({
			email,
			username: opts?.username ?? email,
			enabled: true,
			emailVerified: true,
			...(opts?.firstName ? { firstName: opts.firstName } : {}),
			...(opts?.lastName ? { lastName: opts.lastName } : {})
		})
	});

	if (res.status === 409) throw new UserExistsError();
	if (!res.ok) {
		throw new Error(`createUser ${res.status}: ${await kcErrorBody(res)}`);
	}

	const location = res.headers.get('Location');
	if (!location) throw new Error('No Location header in create user response');
	return location.split('/').pop()!;
}

export async function createOrganization(name: string): Promise<string> {
	const alias = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
	const res = await kcFetch('/organizations', {
		method: 'POST',
		body: JSON.stringify({ name, alias, enabled: true })
	});
	if (!res.ok) throw new Error(`createOrganization ${res.status}: ${await kcErrorBody(res)}`);
	const location = res.headers.get('Location');
	if (!location) throw new Error('No Location header');
	return location.split('/').pop()!;
}

export async function deleteOrganization(kcOrgId: string): Promise<void> {
	const res = await kcFetch(`/organizations/${encodeURIComponent(kcOrgId)}`, { method: 'DELETE' });
	if (!res.ok && res.status !== 404) {
		throw new Error(`deleteOrganization ${res.status}: ${await kcErrorBody(res)}`);
	}
}

export async function addToOrg(userId: string, kcOrgId: string): Promise<void> {
	const res = await kcFetch(`/organizations/${encodeURIComponent(kcOrgId)}/members`, {
		method: 'POST',
		body: JSON.stringify(userId)
	});
	if (!res.ok && res.status !== 409) {
		throw new Error(`addToOrg ${res.status}: ${await kcErrorBody(res)}`);
	}
}

export async function assignAdminRole(userId: string): Promise<void> {
	const rolesRes = await kcFetch('/roles/admin');
	if (!rolesRes.ok) {
		throw new Error(`Failed to get admin role: ${rolesRes.status}`);
	}
	const role: { id: string; name: string } = await rolesRes.json();

	const res = await kcFetch(`/users/${encodeURIComponent(userId)}/role-mappings/realm`, {
		method: 'POST',
		body: JSON.stringify([role])
	});
	if (!res.ok) {
		throw new Error(`Failed to assign admin role: ${res.status}`);
	}
}

export async function listUsersWithRole(roleName: string): Promise<KcUser[]> {
	const res = await kcFetch(`/roles/${encodeURIComponent(roleName)}/users`);
	if (!res.ok) {
		return [];
	}
	return res.json() as Promise<KcUser[]>;
}

export async function revokeAdminRole(userId: string): Promise<void> {
	const rolesRes = await kcFetch('/roles/admin');
	if (!rolesRes.ok) throw new Error(`Failed to get admin role: ${rolesRes.status}`);
	const role: { id: string; name: string } = await rolesRes.json();
	const res = await kcFetch(`/users/${encodeURIComponent(userId)}/role-mappings/realm`, {
		method: 'DELETE',
		body: JSON.stringify([role])
	});
	if (!res.ok && res.status !== 404) throw new Error(`Failed to revoke admin role: ${res.status}`);
}

export async function setUserPassword(userId: string, password: string): Promise<void> {
	const res = await kcFetch(`/users/${encodeURIComponent(userId)}/reset-password`, {
		method: 'PUT',
		body: JSON.stringify({ type: 'password', temporary: false, value: password })
	});
	if (!res.ok) throw new Error(`KC setUserPassword failed: ${res.status}`);
}

export async function sendSetPasswordEmail(userId: string): Promise<void> {
	const res = await kcFetch(`/users/${encodeURIComponent(userId)}/execute-actions-email`, {
		method: 'PUT',
		body: JSON.stringify(['UPDATE_PASSWORD'])
	});
	if (!res.ok) {
		throw new Error(`sendSetPasswordEmail ${res.status}: ${await kcErrorBody(res)}`);
	}
}

export async function removeFromOrg(userId: string, kcOrgId: string): Promise<void> {
	const res = await kcFetch(`/organizations/${encodeURIComponent(kcOrgId)}/members/${encodeURIComponent(userId)}`, {
		method: 'DELETE'
	});
	if (!res.ok && res.status !== 404) {
		throw new Error(`Failed to remove user from org: ${res.status}`);
	}
}

export async function deleteUser(userId: string): Promise<void> {
	const res = await kcFetch(`/users/${encodeURIComponent(userId)}`, { method: 'DELETE' });
	if (!res.ok && res.status !== 404) {
		throw new Error(`deleteUser ${res.status}: ${await kcErrorBody(res)}`);
	}
}

export async function disableUser(userId: string): Promise<void> {
	const res = await kcFetch(`/users/${encodeURIComponent(userId)}`, {
		method: 'PUT',
		body: JSON.stringify({ enabled: false })
	});
	if (!res.ok && res.status !== 404) {
		throw new Error(`disableUser ${res.status}: ${await kcErrorBody(res)}`);
	}
}

export async function getKcOrgId(orgId: string): Promise<string | null> {
	const row = await db.query.settings.findFirst({
		where: and(eq(settings.orgId, orgId), eq(settings.key, 'kcOrgId'))
	});
	if (row?.value) return row.value;
	return isUuid(orgId) ? orgId : null;
}

export async function bootstrapKcOrgId(): Promise<void> {
	if (!env.KEYCLOAK_ADMIN_URL || !env.KEYCLOAK_ADMIN_CLIENT_SECRET) return;
	const existing = await db.query.settings.findFirst({
		where: and(eq(settings.orgId, 'default'), eq(settings.key, 'kcOrgId'))
	});
	if (existing) return;
	try {
		const res = await kcFetch('/organizations');
		if (!res.ok) return;
		const orgs: { id: string; name: string }[] = await res.json();
		if (orgs.length === 0) return;
		await db.insert(settings).values({ orgId: 'default', key: 'kcOrgId', value: orgs[0].id })
			.onConflictDoNothing();
		console.log('[keycloak] kcOrgId auto-configured:', orgs[0].id);
	} catch (e) {
		console.warn('[keycloak] kcOrgId bootstrap failed (non-fatal):', e);
	}
}

let masterTokenCache: { token: string; expiresAt: number } | null = null;
let masterTokenFailed = false;

async function getMasterAdminToken(): Promise<string | null> {
	if (!env.KEYCLOAK_ADMIN_URL) return null;
	if (!env.KEYCLOAK_ADMIN_PASSWORD) {
		console.warn('[keycloak] KEYCLOAK_ADMIN_PASSWORD not set — skipping master admin auth');
		return null;
	}
	if (masterTokenFailed) return null;
	if (masterTokenCache && Date.now() < masterTokenCache.expiresAt) return masterTokenCache.token;
	try {
		const res = await fetch(`${env.KEYCLOAK_ADMIN_URL}/realms/master/protocol/openid-connect/token`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
			body: new URLSearchParams({
				grant_type: 'password',
				client_id: 'admin-cli',
				username: env.KEYCLOAK_ADMIN_USERNAME ?? 'admin',
				password: env.KEYCLOAK_ADMIN_PASSWORD
			})
		});
		if (!res.ok) {
			console.warn('[keycloak] master admin auth failed:', res.status, '— will not retry this startup');
			masterTokenFailed = true;
			return null;
		}
		const data: { access_token: string; expires_in: number } = await res.json();
		masterTokenCache = { token: data.access_token, expiresAt: Date.now() + (data.expires_in - 60) * 1000 };
		return data.access_token;
	} catch {
		masterTokenFailed = true;
		return null;
	}
}

export async function ensureOrganizationMapper(): Promise<void> {
	if (!env.KEYCLOAK_ADMIN_URL) return;
	try {
		const clientId = env.KEYCLOAK_CLIENT_ID ?? 'scoring-app';
		const realm = env.KEYCLOAK_REALM ?? 'master';
		const base = `${env.KEYCLOAK_ADMIN_URL}/admin/realms/${realm}`;

		// service account may lack manage-clients — try it first, fall back to master admin
		let authHeader: string | null = null;
		const saRes = await kcFetch(`/clients?clientId=${encodeURIComponent(clientId)}`);
		if (saRes.ok) {
			authHeader = `Bearer ${await getAdminToken()}`; // service account works
		} else {
			const masterToken = await getMasterAdminToken();
			if (!masterToken) {
				console.warn('[keycloak] ensureOrganizationMapper: no usable credentials');
				return;
			}
			authHeader = `Bearer ${masterToken}`;
		}

		const headers = { Authorization: authHeader, 'Content-Type': 'application/json' };

		// look up client UUID
		const clientsRes = await fetch(`${base}/clients?clientId=${encodeURIComponent(clientId)}`, { headers });
		if (!clientsRes.ok) { console.warn('[keycloak] ensureOrganizationMapper: clients lookup failed', clientsRes.status); return; }
		const clients: { id: string }[] = await clientsRes.json();
		if (clients.length === 0) return;
		const uuid = clients[0].id;

		const mappersUrl = `${base}/clients/${encodeURIComponent(uuid)}/protocol-mappers/models`;
		const mappersRes = await fetch(mappersUrl, { headers });
		if (!mappersRes.ok) { console.warn('[keycloak] ensureOrganizationMapper: mappers lookup failed', mappersRes.status); return; }
		const mappers: { id: string; name: string; protocolMapper: string; config: Record<string, string> }[] = await mappersRes.json();

		// delete hardcoded org_id mapper if present — it assigns a static org UUID to all users
		const hardcoded = mappers.find((m) => m.protocolMapper === 'oidc-hardcoded-claim-mapper' && m.name === 'org_id');
		if (hardcoded) {
			const delRes = await fetch(`${mappersUrl}/${encodeURIComponent(hardcoded.id)}`, { method: 'DELETE', headers });
			if (delRes.ok) console.log('[keycloak] deleted hardcoded org_id mapper');
			else console.warn('[keycloak] failed to delete hardcoded org_id mapper:', delRes.status);
		}

		// org ID must be in token — KC 26 uses addOrganizationId key
		const desiredConfig = {
			'access.token.claim': 'true',
			'id.token.claim': 'false',
			'lightweight.claim': 'false',
			'introspection.token.claim': 'true',
			'addOrganizationId': 'true'
		};

		const existing = mappers.find((m) => m.protocolMapper === 'oidc-organization-membership-mapper');
		if (existing) {
			if (existing.config?.['addOrganizationId'] === 'true') {
				console.log('[keycloak] organization mapper already configured correctly');
				return;
			}
			const updateRes = await fetch(`${mappersUrl}/${encodeURIComponent(existing.id)}`, {
				method: 'PUT', headers,
				body: JSON.stringify({ ...existing, config: { ...existing.config, ...desiredConfig } })
			});
			if (!updateRes.ok) console.warn('[keycloak] ensureOrganizationMapper update failed:', updateRes.status);
			else console.log('[keycloak] organization mapper updated to include org ID in token');
			return;
		}

		const addRes = await fetch(mappersUrl, {
			method: 'POST', headers,
			body: JSON.stringify({
				name: 'organization',
				protocol: 'openid-connect',
				protocolMapper: 'oidc-organization-membership-mapper',
				consentRequired: false,
				config: desiredConfig
			})
		});
		if (!addRes.ok) console.warn('[keycloak] ensureOrganizationMapper add failed:', addRes.status);
		else console.log('[keycloak] organization mapper ensured with org ID in token');
	} catch (e) {
		console.warn('[keycloak] ensureOrganizationMapper failed (non-fatal):', e);
	}
}

export async function ensureRealmSettings(): Promise<void> {
	if (!env.KEYCLOAK_ADMIN_URL) return;
	try {
		const masterToken = await getMasterAdminToken();
		if (!masterToken) {
			console.warn('[keycloak] ensureRealmSettings: no master admin token');
			return;
		}
		const realm = env.KEYCLOAK_REALM ?? 'master';
		const res = await fetch(`${env.KEYCLOAK_ADMIN_URL}/admin/realms/${realm}`, {
			method: 'PUT',
			headers: { Authorization: `Bearer ${masterToken}`, 'Content-Type': 'application/json' },
			// realm.json only applies on first import, so settings the app relies on are patched here.
			// resetPasswordAllowed backs the "Passwort vergessen?" link on /signin; German first for
			// Keycloak's built in pages (password reset, info, error).
			body: JSON.stringify({
				registrationEmailAsUsername: false,
				resetPasswordAllowed: true,
				// App sessions refresh against the Keycloak SSO session, so it must outlive the app's
				// 7 day session (Keycloak defaults: 30 min idle, 10 h max)
				ssoSessionIdleTimeout: 7 * 24 * 3600,
				ssoSessionMaxLifespan: 30 * 24 * 3600,
				internationalizationEnabled: true,
				supportedLocales: ['de', 'en'],
				defaultLocale: 'de'
			})
		});
		if (!res.ok) console.warn('[keycloak] ensureRealmSettings failed:', res.status);
		else console.log('[keycloak] realm settings ensured: registrationEmailAsUsername=false, resetPasswordAllowed=true, defaultLocale=de');
	} catch (e) {
		console.warn('[keycloak] ensureRealmSettings failed (non-fatal):', e);
	}
}

export async function ensureDirectAccessGrants(): Promise<void> {
	if (!env.KEYCLOAK_ADMIN_URL) return;
	try {
		const masterToken = await getMasterAdminToken();
		if (!masterToken) return;
		const realm = env.KEYCLOAK_REALM ?? 'scoring';
		const base = `${env.KEYCLOAK_ADMIN_URL}/admin/realms/${realm}`;
		const headers = { Authorization: `Bearer ${masterToken}`, 'Content-Type': 'application/json' };
		const clientId = env.KEYCLOAK_CLIENT_ID ?? 'scoring-app';
		const searchRes = await fetch(`${base}/clients?clientId=${encodeURIComponent(clientId)}`, { headers });
		if (!searchRes.ok) return;
		const clients: { id: string; directAccessGrantsEnabled: boolean }[] = await searchRes.json();
		if (clients.length === 0) return;
		const client = clients[0];
		if (client.directAccessGrantsEnabled) {
			console.log('[keycloak] direct access grants already enabled');
			return;
		}
		const res = await fetch(`${base}/clients/${encodeURIComponent(client.id)}`, {
			method: 'PUT', headers,
			body: JSON.stringify({ ...client, directAccessGrantsEnabled: true })
		});
		if (!res.ok) {
			console.warn('[keycloak] ensureDirectAccessGrants failed:', res.status, await kcErrorBody(res));
			return;
		}
		console.log('[keycloak] direct access grants enabled');
	} catch (e) {
		console.warn('[keycloak] ensureDirectAccessGrants failed (non-fatal):', e);
	}
}

/**
 * Resolve a KC org alias to its UUID using the service account.
 * The `organization` token claim always contains the alias as a key — even when
 * `addOrganizationId` is not configured. This requires only org-list permission
 * (which the service account has) and no master admin credentials.
 */
export async function getKcOrgIdFromAlias(alias: string): Promise<string | undefined> {
	try {
		const res = await kcFetch(`/organizations?search=${encodeURIComponent(alias)}&exact=true`);
		if (res.ok) {
			const orgs: { id: string; alias: string }[] = await res.json();
			const match = orgs.find((o) => o.alias === alias);
			return match?.id;
		}
		// KC may not support ?exact=true — fall back to unfiltered search
		const res2 = await kcFetch(`/organizations?search=${encodeURIComponent(alias)}`);
		if (res2.ok) {
			const orgs: { id: string; alias: string }[] = await res2.json();
			const match = orgs.find((o) => o.alias === alias);
			if (match) return match.id;
		}
		// ?search= matches name/domain only; alias differs from name for most orgs. List and match alias.
		const all = await kcFetch('/organizations?max=200');
		if (!all.ok) {
			console.warn('[keycloak] getKcOrgIdFromAlias: listing organizations failed:', all.status);
			return undefined;
		}
		const orgs: { id: string; alias: string }[] = await all.json();
		return orgs.find((o) => o.alias === alias)?.id;
	} catch (e) {
		console.warn('[keycloak] getKcOrgIdFromAlias failed:', e);
		return undefined;
	}
}

/**
 * Last-resort: enumerate all KC orgs via service account, scan members for userId.
 * Works with zero master admin credentials — service account has org-list + member-list.
 */
export async function getKcOrgIdByScanningMembers(userId: string): Promise<string | undefined> {
	try {
		const orgsRes = await kcFetch('/organizations?max=200');
		if (!orgsRes.ok) return undefined;
		const orgs: { id: string }[] = await orgsRes.json();
		for (const org of orgs) {
			const membersRes = await kcFetch(`/organizations/${encodeURIComponent(org.id)}/members?max=200`);
			if (!membersRes.ok) continue;
			const members: { id: string }[] = await membersRes.json();
			if (members.some((m) => m.id === userId)) return org.id;
		}
		return undefined;
	} catch {
		return undefined;
	}
}

/** Returns null when neither the service account nor master admin could look up the user's organizations. */
export async function listKcOrgIdsForUser(userId: string): Promise<string[] | null> {
	// try service account first; fall back to master admin (service account may lack view-users)
	const res = await kcFetch(`/users/${encodeURIComponent(userId)}/organizations`);
	if (res.ok) {
		const orgs: { id: string }[] = await res.json();
		return orgs.map((o) => o.id);
	}
	console.warn('[keycloak] getKcOrgIdForUser SA failed:', res.status, 'userId:', userId, '— trying master admin');
	const masterToken = await getMasterAdminToken();
	if (!masterToken) return listKcOrgIdsByScanningMembers(userId);
	const realm = env.KEYCLOAK_REALM ?? 'master';
	const fallback = await fetch(`${env.KEYCLOAK_ADMIN_URL}/admin/realms/${realm}/users/${encodeURIComponent(userId)}/organizations`, {
		headers: { Authorization: `Bearer ${masterToken}` }
	});
	if (!fallback.ok) {
		console.warn('[keycloak] getKcOrgIdForUser master fallback failed:', fallback.status, 'userId:', userId);
		return listKcOrgIdsByScanningMembers(userId);
	}
	const orgs: { id: string }[] = await fallback.json();
	return orgs.map((o) => o.id);
}

/** Service-account-only fallback: every org containing the user, or null if the scan itself failed. */
async function listKcOrgIdsByScanningMembers(userId: string): Promise<string[] | null> {
	try {
		const orgsRes = await kcFetch('/organizations?max=200');
		if (!orgsRes.ok) return null;
		const orgs: { id: string }[] = await orgsRes.json();
		const found: string[] = [];
		for (const org of orgs) {
			const membersRes = await kcFetch(`/organizations/${encodeURIComponent(org.id)}/members?max=200`);
			if (!membersRes.ok) return null;
			const members: { id: string }[] = await membersRes.json();
			if (members.some((m) => m.id === userId)) found.push(org.id);
		}
		return found;
	} catch {
		return null;
	}
}

export async function getKcOrgIdForUser(userId: string): Promise<string | undefined> {
	const orgIds = await listKcOrgIdsForUser(userId);
	return orgIds?.[0];
}

/**
 * Returns null when the email belongs to a user who is a member of any organization; such users
 * are never pulled into another org. A user without any org (left over after removal) is reused.
 */
export async function inviteUserByEmail(email: string, kcOrgId: string): Promise<string | null> {
	const existing = await getUserByEmail(email);
	if (existing) {
		const orgIds = await listKcOrgIdsForUser(existing.id);
		if (orgIds === null || orgIds.length > 0) return null;
	}
	let userId = existing?.id;
	if (!userId) {
		try {
			userId = await createUser(email);
		} catch (err) {
			if (err instanceof UserExistsError) return null;
			throw err;
		}
	}
	await addToOrg(userId, kcOrgId);
	try {
		await sendSetPasswordEmail(userId);
	} catch {
		// Email failure is non-fatal — user can still be resent later
	}
	return userId;
}

export interface KcUserWithStatus {
	id: string;
	email: string;
	firstName?: string;
	lastName?: string;
	enabled: boolean;
	emailVerified: boolean;
}

/** List org members enriched with emailVerified flag (pending = emailVerified: false) */
export async function listOrgMembersWithStatus(kcOrgId: string): Promise<KcUserWithStatus[]> {
	const members = await listOrgMembers(kcOrgId);
	const token = await getAdminToken();
	const enriched = await Promise.all(
		members.map(async (m) => {
			try {
				const res = await fetch(`${getBaseUrl()}/users/${encodeURIComponent(m.id)}`, {
					headers: { Authorization: `Bearer ${token}` }
				});
				const user = res.ok ? await res.json() : {};
				return {
					id: m.id,
					email: m.email ?? user.email ?? '',
					firstName: user.firstName as string | undefined,
					lastName: user.lastName as string | undefined,
					enabled: (user.enabled as boolean) ?? true,
					emailVerified: (user.emailVerified as boolean) ?? false
				};
			} catch {
				return { id: m.id, email: m.email ?? '', enabled: true, emailVerified: false };
			}
		})
	);
	return enriched;
}

export async function resendInvite(userId: string, _kcOrgId: string): Promise<void> {
	await sendSetPasswordEmail(userId);
}

export async function syncClientRedirectUri(origin: string): Promise<void> {
	if (!env.KEYCLOAK_ADMIN_URL || !env.KEYCLOAK_ADMIN_CLIENT_SECRET) return;
	try {
		const clientId = env.KEYCLOAK_CLIENT_ID ?? 'scoring-app';
		const searchRes = await kcFetch(`/clients?clientId=${encodeURIComponent(clientId)}`);
		if (!searchRes.ok) return;
		const clients: { id: string; redirectUris: string[]; webOrigins: string[] }[] = await searchRes.json();
		if (clients.length === 0) return;
		const client = clients[0];
		const uri = `${origin}/*`;
		if (client.redirectUris.includes(uri)) return;
		await kcFetch(`/clients/${encodeURIComponent(client.id)}`, {
			method: 'PUT',
			body: JSON.stringify({
				...client,
				redirectUris: [...client.redirectUris, uri],
				webOrigins: client.webOrigins.includes(origin)
					? client.webOrigins
					: [...client.webOrigins, origin]
			})
		});
		console.log('[keycloak] redirect URI registered:', uri);
	} catch (e) {
		console.warn('[keycloak] syncClientRedirectUri failed (non-fatal):', e);
	}
}
