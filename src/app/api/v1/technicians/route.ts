import { listTechnicians } from '@/server/services/users';
import { respond } from '../respond';

export async function GET() {
  return respond(async (actor) =>
    (await listTechnicians(actor)).map((t) => ({ userId: t.userId, name: t.displayName })),
  );
}
