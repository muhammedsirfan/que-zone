/** Single source for database enum values (PLAN §5.2). The Drizzle pgEnums are built from these. */
/** The role key the customer acts under when approving on the tracking page (Q87). Not a stored role. */
export const CUSTOMER_ROLE = 'customer';
export const PERM_SCOPES = ['all', 'assigned'] as const;
export const ACTOR_TYPES = ['staff', 'system', 'ai', 'agent', 'customer', 'platform'] as const;
export type ActorType = (typeof ACTOR_TYPES)[number];
export const TICKET_PRIORITIES = ['low', 'normal', 'high', 'urgent'] as const;
export const HOLD_REASONS = ['waiting_parts', 'waiting_customer', 'other'] as const;
export const TICKET_RESOLUTIONS = ['repaired', 'returned_unrepaired', 'cancelled'] as const;
export const APPROVAL_DECISIONS = ['approved', 'rejected'] as const;
export const APPROVAL_CHANNELS = ['in_person', 'phone', 'tracking_link', 'voice_agent'] as const;
export type ApprovalChannel = (typeof APPROVAL_CHANNELS)[number];
export const TEST_OUTCOMES = ['passed', 'failed'] as const;
export const TRANSITION_KINDS = ['forward', 'back', 'cancel', 'reopen'] as const;
export const PHOTO_KINDS = ['intake', 'inspection', 'repair', 'handover', 'other', 'signature'] as const;
export const PREFERRED_LANGUAGES = ['en', 'ar', 'hi'] as const;
export type PreferredLanguage = (typeof PREFERRED_LANGUAGES)[number];
/** Keys of the built-in business types (M11 templates; data since M19, migration 0018). */
export const TEMPLATE_KEYS = ['electronics', 'laptops', 'mobile', 'vehicles', 'appliances', 'other'] as const;
/** M20 billing (spec §6.5). Stored as text with a check, like other small lists added after M2. */
export const SUBSCRIPTION_STATUSES = ['trialing', 'active', 'past_due', 'suspended', 'cancelled'] as const;
export const SUBSCRIPTION_EVENT_TYPES = [
  'created',
  'trial_started',
  'trial_extended',
  'plan_changed',
  'band_changed',
  'suspended',
  'reactivated',
  'cancelled',
] as const;
export const VOICE_BILLING_MODES = ['prepaid', 'usage'] as const;
/** `usage_charge`: voice billed on the next invoice; the balance does not change (Q107). */
export const LEDGER_KINDS = [
  'topup',
  'call_charge',
  'chat_charge',
  'usage_charge',
  'adjustment',
  'refund',
] as const;
export const CALL_CHANNELS = ['phone', 'web'] as const;
export const CALL_OUTCOMES = [
  'status_given',
  'note_added',
  'callback_requested',
  'not_verified',
  'handed_to_staff',
  'failed',
] as const;
export type CallOutcome = (typeof CALL_OUTCOMES)[number];
export const INVOICE_STATUSES = ['open', 'paid', 'void'] as const;
export const CUSTOM_FIELD_TYPES = ['text', 'number', 'date', 'boolean', 'select'] as const;
export const HISTORY_EVENTS = [
  'created',
  'stage_changed',
  'hold_set',
  'hold_released',
  'closed',
  'reopened',
  'assigned',
] as const;
export const LABEL_FIELDS = [
  'ticket_number',
  'item_index',
  'item_summary',
  'item_identifier',
  'received_date',
  'expected_date',
  'business_name',
  'business_phone',
  'customer_name',
  'technician_name',
] as const;

export type TemplateKey = (typeof TEMPLATE_KEYS)[number];
export type TransitionKind = (typeof TRANSITION_KINDS)[number];
export type TicketResolution = (typeof TICKET_RESOLUTIONS)[number];
export type LabelField = (typeof LABEL_FIELDS)[number];
