import { describe, expect, it } from 'vitest';
import { listMoves } from '@/server/services/workflow';
import { makeBusiness, makeUser } from '../fixtures';

describe('board moves', () => {
  it('offers only the steps the workflow allows from each step, never a skip ahead', async () => {
    const businessId = await makeBusiness();
    const manager = await makeUser(businessId, 'manager');
    const moves = await listMoves(manager.actor);

    expect(moves.inspection).toContain('estimate');
    expect(moves.inspection).not.toContain('repair');
    expect(moves.approval).toEqual(expect.arrayContaining(['repair', 'handover']));
    expect(moves.intake).not.toContain('testing');
  });

  it('gives nothing to a role that may not move tickets', async () => {
    const businessId = await makeBusiness();
    const manager = await makeUser(businessId, 'manager');
    const none = { ...manager.actor, permissions: {} };
    expect(await listMoves(none)).toEqual({});
  });
});
