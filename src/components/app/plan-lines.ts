import { fmt, STRINGS } from '@/shared/strings/en';

/** What a plan card needs to know about a plan (no prices). */
export interface PlanFeaturesView {
  features: { chat: boolean; voice: boolean; phone: boolean; reportsExport: boolean };
  includedChats: number;
  includedVoiceMinutes: number;
}

type BillingText = typeof STRINGS.billing;

/**
 * What a plan includes and leaves out, in the order every plan card lists it (M35, M36). A plain module so the
 * company's pricing cards and the platform's plan picker say the same thing.
 */
export function planLines(plan: PlanFeaturesView, b: BillingText): { text: string; on: boolean }[] {
  const { features } = plan;
  return [
    ...b.baseFeatures.map((text) => ({ text, on: true })),
    {
      text: features.chat
        ? fmt(b.includedLine, { what: b.chat, amount: fmt(b.includedChats, { count: plan.includedChats }) })
        : b.chat,
      on: features.chat,
    },
    {
      text: features.voice
        ? fmt(b.includedLine, {
            what: b.voice,
            amount: fmt(b.includedMinutes, { count: plan.includedVoiceMinutes }),
          })
        : b.voice,
      on: features.voice,
    },
    { text: b.phone, on: features.phone },
    { text: b.reportsExport, on: features.reportsExport },
  ];
}
