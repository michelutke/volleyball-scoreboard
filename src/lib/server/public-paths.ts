export const PUBLIC_PATHS = ['/', '/auth', '/api/health', '/signin', '/signout', '/signup', '/privacy', '/imprint', '/about', '/api/billing/webhook', '/api/auth/auto-login', '/library', '/api/overlay-sandbox', '/api/image-proxy'];

export function isPublicPath(path: string): boolean {
	return PUBLIC_PATHS.some((p) => (p === '/' ? path === '/' : path === p || path.startsWith(p + '/')));
}

const DEV_GALLERY_PATH = '/dev/lineup';

/** The starting lineup gallery needs no login, but only in dev. */
export function isDevGalleryPath(path: string, isDev: boolean): boolean {
	return isDev && path === DEV_GALLERY_PATH;
}
