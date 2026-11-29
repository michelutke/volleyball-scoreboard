import { orgMatchResolver, lineupRosterHandlers } from '$lib/server/lineup-routes.js';
export const { GET } = lineupRosterHandlers(orgMatchResolver);
