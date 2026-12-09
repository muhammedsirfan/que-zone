import { and, asc, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { workflowStages, workflowTransitions } from '@/server/db/schema';
import { withActor } from '@/server/db/with-actor';
import { NotFoundError } from '@/server/lib/errors';
import * as audit from '@/server/services/audit';
import { assertCan, type ActorContext } from '@/server/services/permissions';

const text = z.string().trim().min(1).max(60);

const RenameSchema = z.object({
  stages: z.array(z.object({ id: z.uuid(), name: text, publicLabel: text })).max(50),
  transitions: z.array(z.object({ id: z.uuid(), label: text })).max(100),
});

export interface StepLabels {
  stages: { id: string; key: string; name: string; publicLabel: string }[];
  transitions: { id: string; fromKey: string; toKey: string; label: string }[];
}

/** The names a business can change for one service type: steps, what the customer reads, and buttons. */
export async function listStepLabels(actor: ActorContext, serviceTypeId: string): Promise<StepLabels> {
  assertCan(actor, 'workflow.manage');
  return withActor(actor, async (tx) => {
    const stages = await tx
      .select({
        id: workflowStages.id,
        key: workflowStages.key,
        name: workflowStages.name,
        publicLabel: workflowStages.publicLabel,
      })
      .from(workflowStages)
      .where(
        and(eq(workflowStages.businessId, actor.businessId), eq(workflowStages.serviceTypeId, serviceTypeId)),
      )
      .orderBy(asc(workflowStages.position));
    const key = new Map(stages.map((s) => [s.id, s.key]));
    const edges = await tx
      .select({
        id: workflowTransitions.id,
        from: workflowTransitions.fromStageId,
        to: workflowTransitions.toStageId,
        label: workflowTransitions.label,
      })
      .from(workflowTransitions)
      .where(
        and(
          eq(workflowTransitions.businessId, actor.businessId),
          eq(workflowTransitions.serviceTypeId, serviceTypeId),
          eq(workflowTransitions.isActive, true),
        ),
      );
    // Steps in display order; moves grouped by the step they leave, so the list does not shuffle after a save.
    const place = new Map(stages.map((s, index) => [s.id, index]));
    const ordered = [...edges].sort(
      (a, b) =>
        (place.get(a.from) ?? 0) - (place.get(b.from) ?? 0) ||
        (place.get(a.to) ?? 0) - (place.get(b.to) ?? 0),
    );
    return {
      stages,
      transitions: ordered.map((e) => ({
        id: e.id,
        fromKey: key.get(e.from) ?? '',
        toKey: key.get(e.to) ?? '',
        label: e.label,
      })),
    };
  });
}

/**
 * Changes only names and labels. Stage keys, the graph, guards and roles are not touched, so a rename can
 * never change what a step lets anyone do.
 */
export async function renameSteps(actor: ActorContext, serviceTypeId: string, raw: unknown): Promise<void> {
  const input = RenameSchema.parse(raw);
  assertCan(actor, 'workflow.manage');
  await withActor(actor, async (tx) => {
    const stageIds = input.stages.map((s) => s.id);
    const edgeIds = input.transitions.map((t) => t.id);
    if (stageIds.length > 0) {
      const found = await tx
        .select({ id: workflowStages.id })
        .from(workflowStages)
        .where(
          and(
            inArray(workflowStages.id, stageIds),
            eq(workflowStages.businessId, actor.businessId),
            eq(workflowStages.serviceTypeId, serviceTypeId),
          ),
        );
      if (found.length !== new Set(stageIds).size) throw new NotFoundError();
    }
    if (edgeIds.length > 0) {
      const found = await tx
        .select({ id: workflowTransitions.id })
        .from(workflowTransitions)
        .where(
          and(
            inArray(workflowTransitions.id, edgeIds),
            eq(workflowTransitions.businessId, actor.businessId),
            eq(workflowTransitions.serviceTypeId, serviceTypeId),
          ),
        );
      if (found.length !== new Set(edgeIds).size) throw new NotFoundError();
    }
    for (const stage of input.stages) {
      await tx
        .update(workflowStages)
        .set({ name: stage.name, publicLabel: stage.publicLabel })
        .where(and(eq(workflowStages.id, stage.id), eq(workflowStages.businessId, actor.businessId)));
    }
    for (const edge of input.transitions) {
      await tx
        .update(workflowTransitions)
        .set({ label: edge.label })
        .where(
          and(eq(workflowTransitions.id, edge.id), eq(workflowTransitions.businessId, actor.businessId)),
        );
    }
    await audit.record(tx, actor, 'workflow.rename', 'service_type', serviceTypeId, undefined, {
      stages: input.stages.length,
      transitions: input.transitions.length,
    });
  });
}
