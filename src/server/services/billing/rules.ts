/** Billing maths with no database (spec §9 Billing, §11 unit tests). */

export interface Band {
  id: string;
  minStaff: number;
  maxStaff: number;
  monthlyPriceMinor: number;
  isActive?: boolean;
}

/** True when two active bands of one plan share a staff count (inclusive ranges). */
export function bandsOverlap(bands: Band[]): boolean {
  const active = bands.filter((b) => b.isActive !== false).sort((a, b) => a.minStaff - b.minStaff);
  return active.some((band, i) => i > 0 && band.minStaff <= active[i - 1]!.maxStaff);
}

/** The active band that covers a staff count, or null. */
export function bandFor(bands: Band[], staff: number): Band | null {
  return bands.find((b) => b.isActive !== false && staff >= b.minStaff && staff <= b.maxStaff) ?? null;
}

/**
 * How much of a use is inside the plan's monthly allowance and how much is charged (M34). `used` is what the
 * period had already used before this one.
 */
export function includedSplit(
  units: number,
  used: number,
  included: number,
): { included: number; charged: number } {
  const left = Math.max(0, included - used);
  const inside = Math.min(Math.max(0, units), left);
  return { included: inside, charged: Math.max(0, units) - inside };
}

/** Started minutes of a call: what is counted against the allowance and charged (Q70). */
export const callMinutes = (seconds: number) => (seconds <= 0 ? 0 : Math.ceil(seconds / 60));

/** A call costs every started minute at the rate (Q70). */
export function callCharge(seconds: number, ratePerMinuteMinor: number): number {
  if (seconds <= 0) return 0;
  return Math.ceil(seconds / 60) * ratePerMinuteMinor;
}

/** The period that starts on `start` (YYYY-MM-DD): one calendar month, last day included. */
export function periodFrom(start: string): { start: string; end: string } {
  const [y, m, d] = start.split('-').map(Number) as [number, number, number];
  const next = new Date(Date.UTC(y, m, d));
  next.setUTCDate(next.getUTCDate() - 1);
  return { start, end: next.toISOString().slice(0, 10) };
}

/** The day after a date, as YYYY-MM-DD. */
export function dayAfter(date: string): string {
  const next = new Date(`${date}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
}

export const WARNING_KEYS = [
  'trial_ending',
  'trial_ended',
  'payment_due',
  'over_limit',
  'low_balance',
  'voice_blocked',
  'chat_blocked',
  'suspended',
  'inactive',
] as const;
export type WarningKey = (typeof WARNING_KEYS)[number];

export interface EntitlementInput {
  now: Date;
  subscription: {
    status: string;
    trialEndsAt: Date | null;
    voiceBillingMode: string;
    lowBalanceThresholdMinor: number;
    autoBlock: boolean;
    usageCapMinor: number | null;
  } | null;
  features: PlanFeatureFlags;
  /** What the plan includes each month, and what this period has used (M34). */
  included?: Usage;
  used?: Usage;
  maxStaff: number | null;
  staffCount: number;
  balanceMinor: number;
  /** Voice charged to the account since the last invoice (usage mode). */
  unbilledUsageMinor: number;
  hasOverdueInvoice: boolean;
  /** Only the platform passes it (Q105). */
  lastTicketAt?: Date | null;
}

export interface PlanFeatureFlags {
  chat: boolean;
  voice: boolean;
  phone: boolean;
  reportsExport: boolean;
}

export interface Usage {
  chats: number;
  voiceMinutes: number;
}

export interface Entitlements {
  /** False for a business with no subscription: no limits (Q101). */
  managed: boolean;
  status: 'trialing' | 'active' | 'past_due' | 'suspended' | 'cancelled';
  features: PlanFeatureFlags;
  staffLimit: number | null;
  staffCount: number;
  voiceBlocked: boolean;
  chatBlocked: boolean;
  included: Usage;
  used: Usage;
  balanceMinor: number;
  warnings: WarningKey[];
}

const DAY = 86_400_000;

/** One answer to "what may this business do now?" (spec §5.3). Worked out when read (Q104). */
export function entitlements(input: EntitlementInput): Entitlements {
  const { subscription: sub, now } = input;
  const included = input.included ?? { chats: 0, voiceMinutes: 0 };
  const used = input.used ?? { chats: 0, voiceMinutes: 0 };
  const warnings: WarningKey[] = [];
  if (input.lastTicketAt !== undefined) {
    const last = input.lastTicketAt?.getTime() ?? 0;
    if (now.getTime() - last > 14 * DAY) warnings.push('inactive');
  }
  if (!sub) {
    return {
      managed: false,
      status: 'active',
      features: { chat: false, voice: false, phone: false, reportsExport: false },
      staffLimit: null,
      staffCount: input.staffCount,
      voiceBlocked: true,
      chatBlocked: true,
      included,
      used,
      balanceMinor: input.balanceMinor,
      warnings,
    };
  }

  let status = sub.status as Entitlements['status'];
  if (status === 'trialing' && sub.trialEndsAt) {
    const left = sub.trialEndsAt.getTime() - now.getTime();
    if (left <= 0) {
      status = 'past_due';
      warnings.push('trial_ended');
    } else if (left <= 7 * DAY) warnings.push('trial_ending');
  }
  if (status === 'active' && input.hasOverdueInvoice) status = 'past_due';
  if (input.hasOverdueInvoice) warnings.push('payment_due');
  if (status === 'suspended') warnings.push('suspended');
  if (input.maxStaff !== null && input.staffCount > input.maxStaff) warnings.push('over_limit');

  const prepaid = sub.voiceBillingMode === 'prepaid';
  const { chat, voice } = input.features;
  // An allowance nearly used up (or none at all) is when the credit balance starts to matter.
  const nearlyUsed = (kind: keyof Usage) => used[kind] >= included[kind] * 0.8;
  const leftOver = (kind: keyof Usage) => used[kind] < included[kind];
  if (
    prepaid &&
    input.balanceMinor < sub.lowBalanceThresholdMinor &&
    ((voice && nearlyUsed('voiceMinutes')) || (chat && nearlyUsed('chats')))
  ) {
    warnings.push('low_balance');
  }
  const closed = status === 'suspended' || status === 'cancelled';
  const outOfCredit =
    (prepaid && sub.autoBlock && input.balanceMinor <= 0) ||
    (!prepaid && sub.usageCapMinor !== null && input.unbilledUsageMinor >= sub.usageCapMinor);
  const blocked = !voice || closed || (outOfCredit && !leftOver('voiceMinutes'));
  const chatBlocked = !chat || closed || (outOfCredit && !leftOver('chats'));
  if (blocked && voice) warnings.push('voice_blocked');
  if (chatBlocked && chat) warnings.push('chat_blocked');

  return {
    managed: true,
    status,
    features: input.features,
    staffLimit: input.maxStaff,
    staffCount: input.staffCount,
    voiceBlocked: blocked,
    chatBlocked,
    included,
    used,
    balanceMinor: input.balanceMinor,
    warnings,
  };
}
