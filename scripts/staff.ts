import { withSystem } from '@/server/db/system';
import { createAccount, type NewMember } from '@/server/services/users';

export async function createStaff(input: Omit<NewMember, 'userId'> & { password: string }): Promise<string> {
  const { password, ...member } = input;
  return createAccount<string>(member, password, withSystem, async (_tx, { userId }) => userId);
}
