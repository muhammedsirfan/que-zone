import { dashboardCounts, searchTickets } from '@/server/services/search';
import { getBusiness } from '@/server/services/tenancy';
import { doNextOrder } from '@/shared/domain/dashboard';
import { toZonedInput } from '@/shared/domain/dates';
import { respond } from '../respond';

/** The phone's home: the counts, the user's open jobs in do-next order, and the newest tickets. */
export async function GET() {
  return respond(async (actor) => {
    const [counts, business, latest] = await Promise.all([
      dashboardCounts(actor),
      getBusiness(actor),
      searchTickets(actor, {}, 5),
    ]);
    const mine = actor.userId
      ? (await searchTickets(actor, { technician: actor.userId, open: '1' }, 100)).tickets
      : [];
    const today = toZonedInput(new Date(), business.timezone).slice(0, 10);
    return { counts, myJobs: doNextOrder(mine, today), latest: latest.tickets };
  });
}
