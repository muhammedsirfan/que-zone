/** The global permission catalog. Must match the rows inserted by the permissions migration. */
const ALL = ['all'] as const;
const BOTH = ['all', 'assigned'] as const;

export const PERMISSIONS = [
  {
    key: 'business.settings.manage',
    description: 'Edit business settings, branding and feature flags',
    scopes: ALL,
  },
  { key: 'user.manage', description: 'Create, deactivate and assign roles to staff', scopes: ALL },
  { key: 'service_type.manage', description: 'Create and edit service types', scopes: ALL },
  { key: 'label_preset.manage', description: 'Create and edit label presets', scopes: ALL },
  { key: 'workflow.manage', description: 'Edit workflow stages and transitions', scopes: ALL },
  { key: 'audit.read', description: 'Read the audit log', scopes: ALL },
  { key: 'dashboard.view', description: 'See the dashboard', scopes: BOTH },
  { key: 'customer.read', description: 'Read customers', scopes: BOTH },
  { key: 'customer.create', description: 'Create customers', scopes: ALL },
  { key: 'customer.update', description: 'Edit customers', scopes: ALL },
  { key: 'ticket.read', description: 'Read tickets', scopes: BOTH },
  { key: 'ticket.create', description: 'Create tickets', scopes: ALL },
  { key: 'ticket.update', description: 'Edit ticket details', scopes: BOTH },
  { key: 'ticket.assign', description: 'Assign technicians', scopes: ALL },
  { key: 'ticket.transition', description: 'Move tickets through the workflow', scopes: BOTH },
  { key: 'ticket.hold', description: 'Set or release on hold', scopes: BOTH },
  { key: 'ticket.reopen', description: 'Reopen closed tickets', scopes: ALL },
  { key: 'inspection.record', description: 'Record inspection findings', scopes: BOTH },
  { key: 'estimate.create', description: 'Create estimates', scopes: BOTH },
  { key: 'approval.record', description: 'Record customer approval', scopes: BOTH },
  { key: 'repair.record', description: 'Record repair notes', scopes: BOTH },
  { key: 'test.record', description: 'Record test results', scopes: BOTH },
  { key: 'handover.record', description: 'Record handover', scopes: BOTH },
  { key: 'note.create', description: 'Add notes', scopes: BOTH },
  { key: 'note.read_internal', description: 'Read internal notes', scopes: BOTH },
  { key: 'photo.upload', description: 'Upload photos', scopes: BOTH },
  { key: 'qr.manage', description: 'Regenerate or revoke QR tags', scopes: ALL },
  { key: 'label.print', description: 'Print labels', scopes: BOTH },
  { key: 'billing.read', description: 'See the plan, usage, invoices and voice wallet', scopes: ALL },
  { key: 'billing.topup', description: 'Top up the voice wallet', scopes: ALL },
  { key: 'report.read', description: 'See the reports', scopes: ALL },
  { key: 'report.export', description: 'Download reports as CSV or PDF', scopes: ALL },
  { key: 'voice.manage', description: 'Voice settings, API keys and the call simulator', scopes: ALL },
  { key: 'voice.read', description: 'See the call log', scopes: ALL },
  { key: 'callback.manage', description: 'See and close callback requests', scopes: ALL },
  { key: 'agent.lookup', description: 'Voice agent: verified status lookup', scopes: ALL },
  { key: 'agent.note', description: 'Voice agent: add a note or a callback request', scopes: ALL },
] as const satisfies readonly { key: string; description: string; scopes: readonly Scope[] }[];

export type Scope = 'all' | 'assigned';
export type PermissionKey = (typeof PERMISSIONS)[number]['key'];
