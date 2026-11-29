import { orgMatchResolver, lineupShowHandlers } from '$lib/server/lineup-routes.js';
export const { POST, DELETE } = lineupShowHandlers(orgMatchResolver);
