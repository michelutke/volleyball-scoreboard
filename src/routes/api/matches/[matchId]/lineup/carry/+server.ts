import { orgMatchResolver, lineupCarryHandlers } from '$lib/server/lineup-routes.js';
export const { POST } = lineupCarryHandlers(orgMatchResolver);
