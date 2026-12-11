import { tryGetSession } from '@/server/auth/actor';
import { UnauthenticatedError } from '@/server/lib/errors';
import { getBranding, getBusiness } from '@/server/services/tenancy';
import { respond } from '../respond';

/** Who is signed in, for the staff phone app (S1). Role names are for display only. */
export async function GET() {
  return respond(async (actor) => {
    const session = await tryGetSession();
    if (!session) throw new UnauthenticatedError();
    const [business, branding] = await Promise.all([getBusiness(actor), getBranding(actor.businessId)]);
    return {
      userId: actor.userId,
      displayName: session.member.displayName,
      email: session.email ?? '',
      business: {
        id: business.id,
        slug: business.slug,
        timezone: business.timezone,
        currency: business.currency,
      },
      branding: { name: branding.name, colour: branding.color, logoUrl: branding.logoUrl },
      vocabulary: business.settings.vocabulary,
      permissions: actor.permissions,
      roleNames: session.roleNames,
      // A user works for exactly one company today (users.loadSession).
      memberships: [{ businessId: business.id, name: branding.name }],
    };
  });
}
