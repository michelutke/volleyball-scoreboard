import { guestMatchResolver, lineupItemHandlers } from '$lib/server/lineup-routes.js';
export const { PUT, DELETE } = lineupItemHandlers(guestMatchResolver);
