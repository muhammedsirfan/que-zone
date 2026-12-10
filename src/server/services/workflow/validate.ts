import { CUSTOMER_ROLE, type TransitionKind } from '@/shared/domain/enums';
import { GUARD_PARAMS, type GuardKey, type GuardRef } from './guard-keys';

export interface WorkflowDefinition {
  stages: { id: string; key: string; isInitial: boolean; isTerminal: boolean; closeGuards?: GuardRef[] }[];
  transitions: {
    fromStageId: string;
    toStageId: string;
    kind: TransitionKind;
    guards: GuardRef[];
    allowedRoleKeys: string[];
    isActive: boolean;
  }[];
  knownRoles: string[];
}

function guardProblems(guards: GuardRef[], where: string): string[] {
  return guards.flatMap((guard) => {
    if (!Object.hasOwn(GUARD_PARAMS, guard.key)) return [`${where}: unknown guard "${guard.key}"`];
    const parsed = GUARD_PARAMS[guard.key as GuardKey].safeParse(guard.params);
    return parsed.success ? [] : [`${where}: invalid params for guard "${guard.key}"`];
  });
}

/** Checks one service type's workflow rows. Returns human readable problems; empty means sound. */
export function validateWorkflow({ stages, transitions, knownRoles }: WorkflowDefinition): string[] {
  const problems: string[] = [];
  const byId = new Map(stages.map((s) => [s.id, s]));
  const active = transitions.filter((t) => t.isActive);

  const initial = stages.filter((s) => s.isInitial);
  if (initial.length !== 1) problems.push(`needs exactly one initial stage, found ${initial.length}`);

  for (const stage of stages) {
    problems.push(...guardProblems(stage.closeGuards ?? [], `stage "${stage.key}"`));
  }

  for (const t of active) {
    const where = `${byId.get(t.fromStageId)?.key} → ${byId.get(t.toStageId)?.key}`;
    problems.push(...guardProblems(t.guards, where));
    for (const role of t.allowedRoleKeys) {
      if (role !== CUSTOMER_ROLE && !knownRoles.includes(role))
        problems.push(`${where}: unknown role "${role}"`);
    }
    const from = byId.get(t.fromStageId);
    if (from?.isTerminal && t.kind !== 'reopen') {
      problems.push(`terminal stage "${from.key}" may only have reopen transitions`);
    }
  }

  const reached = new Set(initial.map((s) => s.id));
  const queue = [...reached];
  while (queue.length > 0) {
    const current = queue.pop();
    for (const t of active) {
      if (t.fromStageId !== current || t.kind === 'reopen' || reached.has(t.toStageId)) continue;
      reached.add(t.toStageId);
      queue.push(t.toStageId);
    }
  }
  for (const stage of stages) {
    if (!stage.isTerminal && !reached.has(stage.id)) problems.push(`stage "${stage.key}" cannot be reached`);
  }
  return problems;
}
