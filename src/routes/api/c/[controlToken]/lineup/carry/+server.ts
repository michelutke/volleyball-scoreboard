import { guestMatchResolver, lineupCarryHandlers } from '$lib/server/lineup-routes.js';
export const { POST } = lineupCarryHandlers(guestMatchResolver);
