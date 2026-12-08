/** Validates the workflow rows of every business and service type (PLAN §7.3). */
import './load-env';
import { eq } from 'drizzle-orm';
import { businesses, roles, serviceTypes, workflowStages, workflowTransitions } from '@/server/db/schema';
import { withSystem } from '@/server/db/system';
import { validateWorkflow } from '@/server/services/workflow';
import { run } from './cli';

run(async () => {
  const problems = await withSystem(async (tx) => {
    const found: string[] = [];
    const types = await tx
      .select({
        id: serviceTypes.id,
        key: serviceTypes.key,
        businessId: businesses.id,
        slug: businesses.slug,
      })
      .from(serviceTypes)
      .innerJoin(businesses, eq(businesses.id, serviceTypes.businessId));
    for (const type of types) {
      const result = validateWorkflow({
        stages: await tx.select().from(workflowStages).where(eq(workflowStages.serviceTypeId, type.id)),
        transitions: await tx
          .select()
          .from(workflowTransitions)
          .where(eq(workflowTransitions.serviceTypeId, type.id)),
        knownRoles: (
          await tx.select({ key: roles.key }).from(roles).where(eq(roles.businessId, type.businessId))
        ).map((r) => r.key),
      });
      found.push(...result.map((p) => `${type.slug}/${type.key}: ${p}`));
    }
    return found;
  });
  if (problems.length === 0) {
    process.stdout.write('All workflows are sound.\n');
    return;
  }
  throw new Error(problems.join('\n'));
});
