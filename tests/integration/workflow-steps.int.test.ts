import { describe, expect, it } from 'vitest';
import { getPublicStatus, getTrackingUrl } from '@/server/services/qr';
import { getAvailableTransitions, listStepLabels, renameSteps } from '@/server/services/workflow';
import { makeBusiness, makeUser, rawSql, sql } from '../fixtures';
import { makeTicket } from '../fixtures/data';
import { move } from '../fixtures/records';

async function setup() {
  const businessId = await makeBusiness();
  const admin = await makeUser(businessId, 'admin');
  const manager = await makeUser(businessId, 'manager');
  const technician = await makeUser(businessId, 'technician');
  const ticket = await makeTicket(businessId, { technicianId: technician.userId });
  return { businessId, admin, manager, ticket };
}

describe('renaming steps', () => {
  it('shows the new names on buttons and on the customer page, and changes nothing else', async () => {
    const { admin, manager, ticket } = await setup();
    const labels = await listStepLabels(admin.actor, ticket.serviceTypeId);
    const inspection = labels.stages.find((s) => s.key === 'inspection')!;
    const start = labels.transitions.find((t) => t.fromKey === 'intake' && t.toKey === 'inspection')!;

    await renameSteps(admin.actor, ticket.serviceTypeId, {
      stages: [{ id: inspection.id, name: 'Diagnosis', publicLabel: 'Being diagnosed' }],
      transitions: [{ id: start.id, label: 'Start diagnosis' }],
    });

    const moves = await getAvailableTransitions(manager.actor, ticket.id);
    expect(moves.find((m) => m.toStageKey === 'inspection')?.label).toBe('Start diagnosis');
    await move(manager.actor, ticket.id, 'intake', 'inspection');
    const status = await getPublicStatus((await getTrackingUrl(manager.actor, ticket.id))!.split('/t/')[1]!);
    expect(status!.ticket!.stagePublicLabel).toBe('Being diagnosed');

    const after = await listStepLabels(admin.actor, ticket.serviceTypeId);
    expect(after.stages.map((s) => s.key)).toEqual(labels.stages.map((s) => s.key));
    expect(after.transitions.map((t) => `${t.fromKey}>${t.toKey}`)).toEqual(
      labels.transitions.map((t) => `${t.fromKey}>${t.toKey}`),
    );
  });

  it('refuses empty names, other roles and ids from another business', async () => {
    const { admin, manager, ticket } = await setup();
    const labels = await listStepLabels(admin.actor, ticket.serviceTypeId);
    const stage = labels.stages[0]!;
    await expect(
      renameSteps(admin.actor, ticket.serviceTypeId, {
        stages: [{ id: stage.id, name: ' ', publicLabel: 'x' }],
        transitions: [],
      }),
    ).rejects.toThrow();
    await expect(
      renameSteps(manager.actor, ticket.serviceTypeId, {
        stages: [{ id: stage.id, name: 'Nope', publicLabel: 'Nope' }],
        transitions: [],
      }),
    ).rejects.toMatchObject({ code: 'QZ_FORBIDDEN' });

    const other = await setup();
    await expect(
      renameSteps(other.admin.actor, other.ticket.serviceTypeId, {
        stages: [{ id: stage.id, name: 'Steal', publicLabel: 'Steal' }],
        transitions: [],
      }),
    ).rejects.toMatchObject({ code: 'QZ_NOT_FOUND' });
    const [row] = await rawSql<{ name: string }>(
      sql`select name from workflow_stages where id = ${stage.id}`,
    );
    expect(row!.name).toBe(stage.name);
  });
});
