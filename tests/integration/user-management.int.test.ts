import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { roles } from '@/server/db/schema';
import { withActor } from '@/server/db/with-actor';
import { createAuthUser, insertMembership, loadSession } from '@/server/services/users';
import { makeBusiness, makeUser, type TestUser } from '../fixtures';

/** The allowed write path under RLS, not only the refusals. */
async function addMember(by: TestUser) {
  const email = `new-${randomUUID().slice(0, 12)}@example.test`;
  const userId = await createAuthUser(email, 'a-test-password-1');
  await withActor(by.actor, (tx) =>
    insertMembership(tx, {
      businessId: by.actor.businessId,
      userId,
      email,
      displayName: 'New',
      roleKey: 'technician',
      mustChangePassword: true,
      createdBy: by.userId,
    }),
  );
  return userId;
}

describe('user management under RLS', () => {
  it('an admin can add a member and add or rename a role', async () => {
    const admin = await makeUser(await makeBusiness(), 'admin');
    const userId = await addMember(admin);
    expect((await loadSession(userId, 'r'))?.actor.businessId).toBe(admin.actor.businessId);

    const renamed = await withActor(admin.actor, async (tx) => {
      const [role] = await tx
        .insert(roles)
        .values({ businessId: admin.actor.businessId, key: 'helper', name: 'Helper' })
        .returning();
      const [after] = await tx
        .update(roles)
        .set({ name: 'Assistant' })
        .where(eq(roles.id, role!.id))
        .returning();
      return after;
    });
    expect(renamed?.name).toBe('Assistant');
  });

  it('a receptionist cannot add a member', async () => {
    const reception = await makeUser(await makeBusiness(), 'reception');
    await expect(addMember(reception)).rejects.toMatchObject({
      cause: { message: expect.stringMatching(/row-level security/) },
    });
  });
});
