import { PERMISSIONS, type PermissionKey, type Scope } from '@/shared/permissions/keys';

/** Product defaults copied into every new business (PLAN D7, §6.2). Rows can be changed per business. */
export const DEFAULT_ROLES = [
  { key: 'admin', name: 'Admin' },
  { key: 'manager', name: 'Manager' },
  { key: 'reception', name: 'Reception' },
  { key: 'technician', name: 'Technician' },
] as const;

export type DefaultRoleKey = (typeof DEFAULT_ROLES)[number]['key'];

type Grants = Partial<Record<PermissionKey, Scope>>;

const all = (...keys: PermissionKey[]): Grants => Object.fromEntries(keys.map((k) => [k, 'all']));
const assigned = (...keys: PermissionKey[]): Grants => Object.fromEntries(keys.map((k) => [k, 'assigned']));

/** Held only by the voice agent's actor (Q109), never by a staff role. */
export const AGENT_PERMISSIONS = ['agent.lookup', 'agent.note'] as const satisfies readonly PermissionKey[];

const admin = all(
  ...PERMISSIONS.map((p) => p.key).filter((k) => !(AGENT_PERMISSIONS as readonly string[]).includes(k)),
);

const manager = all(
  'audit.read',
  'dashboard.view',
  'customer.read',
  'customer.create',
  'customer.update',
  'ticket.read',
  'ticket.create',
  'ticket.update',
  'ticket.assign',
  'ticket.reopen',
  'ticket.transition',
  'ticket.hold',
  'inspection.record',
  'estimate.create',
  'approval.record',
  'repair.record',
  'test.record',
  'handover.record',
  'note.create',
  'note.read_internal',
  'photo.upload',
  'qr.manage',
  'label.print',
  'voice.read',
  'callback.manage',
  'report.read',
  'report.export',
);

const reception = all(
  'dashboard.view',
  'customer.read',
  'customer.create',
  'customer.update',
  'ticket.read',
  'ticket.create',
  'ticket.update',
  'ticket.transition',
  'ticket.hold',
  'approval.record',
  'handover.record',
  'note.create',
  'note.read_internal',
  'photo.upload',
  'qr.manage',
  'label.print',
  'callback.manage',
);

const technician = assigned(
  'dashboard.view',
  'customer.read',
  'ticket.read',
  'ticket.transition',
  'ticket.hold',
  'inspection.record',
  'estimate.create',
  'repair.record',
  'test.record',
  'note.create',
  'note.read_internal',
  'photo.upload',
);

export const DEFAULT_ROLE_PERMISSIONS: Record<DefaultRoleKey, Grants> = {
  admin,
  manager,
  reception,
  technician,
};
