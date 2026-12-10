import type { TicketResolution, TransitionKind } from '@/shared/domain/enums';
import type { GuardRef } from '@/server/services/workflow';
import type { DefaultRoleKey } from './roles';

interface StageTemplate {
  key: string;
  name: string;
  publicLabel: string;
  isInitial?: boolean;
  isTerminal?: boolean;
  closesOnEnter?: boolean;
  closable?: boolean;
  closeGuards?: GuardRef[];
  allowsHold?: boolean;
}

/** PLAN §7.1. Order here is the display position. */
export const DEFAULT_STAGES: StageTemplate[] = [
  { key: 'intake', name: 'Intake', publicLabel: 'Received', isInitial: true },
  { key: 'inspection', name: 'Inspection', publicLabel: 'Being inspected', allowsHold: true },
  { key: 'estimate', name: 'Estimate', publicLabel: 'Preparing estimate' },
  { key: 'approval', name: 'Approval', publicLabel: 'Waiting for your approval', allowsHold: true },
  { key: 'repair', name: 'Repair', publicLabel: 'In repair', allowsHold: true },
  { key: 'testing', name: 'Testing', publicLabel: 'Quality check' },
  {
    key: 'handover',
    name: 'Handover',
    publicLabel: 'Ready for collection',
    isTerminal: true,
    closable: true,
    closeGuards: [{ key: 'handover_recorded' }, { key: 'all_items_checked' }],
  },
  { key: 'cancelled', name: 'Cancelled', publicLabel: 'Cancelled', isTerminal: true, closesOnEnter: true },
];

interface TransitionTemplate {
  from: string;
  to: string;
  kind: TransitionKind;
  label: string;
  roles: (DefaultRoleKey | 'customer')[];
  guards?: GuardRef[];
  requiresReason?: boolean;
  setsResolution?: TicketResolution;
  allowedWhileOnHold?: boolean;
}

const AMR: DefaultRoleKey[] = ['admin', 'manager', 'reception'];
const AMT: DefaultRoleKey[] = ['admin', 'manager', 'technician'];
const AM: DefaultRoleKey[] = ['admin', 'manager'];

const forward = (
  from: string,
  to: string,
  label: string,
  roles: (DefaultRoleKey | 'customer')[],
  guards: GuardRef[],
  setsResolution?: TicketResolution,
): TransitionTemplate => ({ from, to, kind: 'forward', label, roles, guards, setsResolution });

const cancel = (from: string, roles: DefaultRoleKey[]): TransitionTemplate => ({
  from,
  to: 'cancelled',
  kind: 'cancel',
  label: 'Cancel ticket',
  roles,
  requiresReason: true,
  setsResolution: 'cancelled',
  allowedWhileOnHold: true,
});

const reopen = (from: string, to: string): TransitionTemplate => ({
  from,
  to,
  kind: 'reopen',
  label: 'Reopen',
  roles: AM,
  guards: [{ key: 'ticket_closed' }],
  requiresReason: true,
});

/** PLAN §7.2: exactly 16 rows. */
export const DEFAULT_TRANSITIONS: TransitionTemplate[] = [
  forward('intake', 'inspection', 'Start inspection', AMR, [{ key: 'technician_assigned' }]),
  forward('inspection', 'estimate', 'Inspection done', AMT, [{ key: 'inspection_recorded' }]),
  forward('estimate', 'approval', 'Send for approval', [...AMR, 'technician'], [{ key: 'estimate_exists' }]),
  forward(
    'approval',
    'repair',
    'Approved: start repair',
    [...AMR, 'customer'],
    [{ key: 'approval_is', params: { decision: 'approved' } }],
  ),
  forward(
    'approval',
    'handover',
    'Rejected: return item',
    [...AMR, 'customer'],
    [{ key: 'approval_is', params: { decision: 'rejected' } }],
    'returned_unrepaired',
  ),
  forward('repair', 'testing', 'Repair done', AMT, [{ key: 'repair_recorded' }]),
  {
    from: 'testing',
    to: 'repair',
    kind: 'back',
    label: 'Test failed: back to repair',
    roles: AMT,
    guards: [{ key: 'latest_test_is', params: { outcome: 'failed' } }],
  },
  forward(
    'testing',
    'handover',
    'Test passed',
    AMT,
    [{ key: 'latest_test_is', params: { outcome: 'passed' } }],
    'repaired',
  ),
  cancel('intake', AMR),
  cancel('inspection', AMR),
  cancel('estimate', AMR),
  cancel('approval', AMR),
  cancel('repair', AM),
  cancel('testing', AM),
  reopen('handover', 'inspection'),
  reopen('cancelled', 'intake'),
];
