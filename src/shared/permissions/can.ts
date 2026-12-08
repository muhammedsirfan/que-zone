import type { PermissionKey, Scope } from './keys';

export type { PermissionKey, Scope } from './keys';
export type PermissionMap = Readonly<Partial<Record<PermissionKey, Scope>>>;
export type Resource = { type: 'ticket'; assignedTechnicianId: string | null } | { type: 'none' };
export interface PermissionSubject {
  userId: string | null;
  permissions: PermissionMap;
}

/** The single permission rule, used by the server and the UI. */
export function can(
  subject: PermissionSubject,
  action: PermissionKey,
  resource: Resource = { type: 'none' },
): boolean {
  const scope = subject.permissions[action];
  if (scope === 'all') return true;
  if (scope !== 'assigned' || resource.type !== 'ticket') return false;
  return subject.userId !== null && resource.assignedTechnicianId === subject.userId;
}

/** For list queries: tells the caller which rows to filter to. */
export function scopeOf(subject: PermissionSubject, action: PermissionKey): Scope | null {
  return subject.permissions[action] ?? null;
}
