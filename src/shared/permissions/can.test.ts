import { describe, expect, it } from 'vitest';
import { can, scopeOf, type PermissionSubject } from './can';

const tech: PermissionSubject = { userId: 'u1', permissions: { 'ticket.read': 'assigned' } };
const manager: PermissionSubject = { userId: 'u2', permissions: { 'ticket.read': 'all' } };

describe('can', () => {
  it('denies a permission that is not granted', () => {
    expect(can(tech, 'user.manage')).toBe(false);
  });

  it('allows scope "all" for any resource', () => {
    expect(can(manager, 'ticket.read', { type: 'ticket', assignedTechnicianId: 'someone' })).toBe(true);
    expect(can(manager, 'ticket.read')).toBe(true);
  });

  it('allows scope "assigned" only for the subject\'s own ticket', () => {
    expect(can(tech, 'ticket.read', { type: 'ticket', assignedTechnicianId: 'u1' })).toBe(true);
    expect(can(tech, 'ticket.read', { type: 'ticket', assignedTechnicianId: 'u2' })).toBe(false);
    expect(can(tech, 'ticket.read', { type: 'ticket', assignedTechnicianId: null })).toBe(false);
  });

  it('denies scope "assigned" without a resource', () => {
    expect(can(tech, 'ticket.read')).toBe(false);
  });

  it('never matches an unassigned ticket to a subject without a user id', () => {
    const anon: PermissionSubject = { userId: null, permissions: { 'ticket.read': 'assigned' } };
    expect(can(anon, 'ticket.read', { type: 'ticket', assignedTechnicianId: null })).toBe(false);
  });

  it('reports the scope for list queries', () => {
    expect(scopeOf(tech, 'ticket.read')).toBe('assigned');
    expect(scopeOf(tech, 'user.manage')).toBeNull();
  });
});
