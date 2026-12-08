import { describe, expect, it } from 'vitest';
import { validateWorkflow, type WorkflowDefinition } from './validate';

const base = (): WorkflowDefinition => ({
  stages: [
    { id: 'a', key: 'intake', isInitial: true, isTerminal: false },
    { id: 'b', key: 'repair', isInitial: false, isTerminal: false },
    { id: 'c', key: 'done', isInitial: false, isTerminal: true },
  ],
  transitions: [
    {
      fromStageId: 'a',
      toStageId: 'b',
      kind: 'forward',
      guards: [],
      allowedRoleKeys: ['admin'],
      isActive: true,
    },
    {
      fromStageId: 'b',
      toStageId: 'c',
      kind: 'forward',
      guards: [{ key: 'latest_test_is', params: { outcome: 'passed' } }],
      allowedRoleKeys: ['admin'],
      isActive: true,
    },
    {
      fromStageId: 'c',
      toStageId: 'a',
      kind: 'reopen',
      guards: [{ key: 'ticket_closed' }],
      allowedRoleKeys: ['admin'],
      isActive: true,
    },
  ],
  knownRoles: ['admin'],
});

describe('validateWorkflow', () => {
  it('accepts a sound workflow', () => {
    expect(validateWorkflow(base())).toEqual([]);
  });

  it('requires exactly one initial stage', () => {
    const w = base();
    w.stages[1]!.isInitial = true;
    expect(validateWorkflow(w).join()).toMatch(/exactly one initial/);
  });

  it('reports unknown guards and bad guard params', () => {
    const w = base();
    w.transitions[0]!.guards = [{ key: 'nope' }];
    w.transitions[1]!.guards = [{ key: 'latest_test_is', params: { outcome: 'maybe' } }];
    const problems = validateWorkflow(w).join();
    expect(problems).toMatch(/unknown guard "nope"/);
    expect(problems).toMatch(/invalid params for guard "latest_test_is"/);
  });

  it('reports an unreachable non-terminal stage, ignoring reopen and inactive transitions', () => {
    const w = base();
    w.transitions[0]!.isActive = false;
    expect(validateWorkflow(w).join()).toMatch(/"repair" cannot be reached/);
  });

  it('refuses outgoing transitions other than reopen from a terminal stage', () => {
    const w = base();
    w.transitions.push({
      fromStageId: 'c',
      toStageId: 'b',
      kind: 'back',
      guards: [],
      allowedRoleKeys: ['admin'],
      isActive: true,
    });
    expect(validateWorkflow(w).join()).toMatch(/terminal stage "done"/);
  });

  it('reports role keys that do not exist', () => {
    const w = base();
    w.transitions[0]!.allowedRoleKeys = ['ghost'];
    expect(validateWorkflow(w).join()).toMatch(/unknown role "ghost"/);
  });
});
