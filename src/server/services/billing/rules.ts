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
  features: { voice: boolean; reportsExport: boolean };
  maxStaff: number | null;
  staffCount: number;
  balanceMinor: number;
  /** Voice charged to the account since the last invoice (usage mode). */
  unbilledUsageMinor: number;
  hasOverdueInvoice: boolean;
  /** Only the platform passes it (Q105). */
  lastTicketAt?: Date | null;
}

export interface Entitlements {
  /** False for a business with no subscription: no limits (Q101). */
  managed: boolean;
  status: 'trialing' | 'active' | 'past_due' | 'suspended' | 'cancelled';
  features: { voice: boolean; reportsExport: boolean };
  staffLimit: number | null;
  staffCount: number;
  voiceBlocked: boolean;
  balanceMinor: number;
  warnings: WarningKey[];
}

const DAY = 86_400_000;

/** One answer to "what may this business do now?" (spec §5.3). Worked out when read (Q104). */
export function entitlements(input: EntitlementInput): Entitlements {
  const { subscription: sub, now } = input;
  const warnings: WarningKey[] = [];
  if (input.lastTicketAt !== undefined) {
    const last = input.lastTicketAt?.getTime() ?? 0;
    if (now.getTime() - last > 14 * DAY) warnings.push('inactive');
  }
  if (!sub) {
    return {
      managed: false,
      status: 'active',
      features: { voice: false, reportsExport: false },
      staffLimit: null,
      staffCount: input.staffCount,
      voiceBlocked: true,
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
  if (input.features.voice && prepaid && input.balanceMinor < sub.lowBalanceThresholdMinor) {
    warnings.push('low_balance');
  }
  const blocked =
    !input.features.voice ||
    status === 'suspended' ||
    status === 'cancelled' ||
    (prepaid && sub.autoBlock && input.balanceMinor <= 0) ||
    (!prepaid && sub.usageCapMinor !== null && input.unbilledUsageMinor >= sub.usageCapMinor);
  if (blocked && input.features.voice) warnings.push('voice_blocked');

  return {
    managed: true,
    status,
    features: input.features,
    staffLimit: input.maxStaff,
    staffCount: input.staffCount,
    voiceBlocked: blocked,
    balanceMinor: input.balanceMinor,
    warnings,
  };
}
