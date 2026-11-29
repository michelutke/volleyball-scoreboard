import { guestMatchResolver, lineupListHandlers } from '$lib/server/lineup-routes.js';
export const { GET } = lineupListHandlers(guestMatchResolver);
