import { withSystem } from '@/server/db/system';
import { createAuthUser, deleteAuthUser, insertMembership, type NewMember } from '@/server/services/users';

/** Creates the sign-in account and the membership; removes the account again if the second step fails. */
export async function createStaff(input: Omit<NewMember, 'userId'> & { password: string }): Promise<string> {
  const { password, ...member } = input;
  const userId = await createAuthUser(member.email, password);
  try {
    await withSystem((tx) => insertMembership(tx, { ...member, userId }));
  } catch (error) {
    await deleteAuthUser(userId);
    throw error;
  }
  return userId;
}
