import { fmt, STRINGS } from '@/shared/strings/en';

/** What a plan card needs to know about a plan (no prices). */
export interface PlanFeaturesView {
  features: { chat: boolean; voice: boolean; phone: boolean; reportsExport: boolean };
  includedChats: number;
  includedVoiceMinutes: number;
}

type BillingText = typeof STRINGS.billing;

/**
 * What a plan includes, in the order every plan card lists it (user request 2026-12-11): the ticketing system,
 * then each AI feature the plan has. Only what is included: a card never lists what a plan lacks. A plain module
 * so the company's pricing cards and the platform's plan picker say the same thing.
 */
export function planLines(plan: PlanFeaturesView, b: BillingText): string[] {
  const { features } = plan;
  return [
    b.ticketing,
    ...(features.chat
      ? [fmt(b.includedLine, { what: b.chat, amount: fmt(b.includedChats, { count: plan.includedChats }) })]
      : []),
    ...(features.voice
      ? [
          fmt(b.includedLine, {
            what: b.voice,
            amount: fmt(b.includedMinutes, { count: plan.includedVoiceMinutes }),
          }),
        ]
      : []),
    ...(features.phone ? [b.phone] : []),
    ...(features.reportsExport ? [b.reportsExport] : []),
  ];
}
