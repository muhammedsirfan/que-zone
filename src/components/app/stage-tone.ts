/** One colour per step so a ticket's place in the flow can be read at a glance. Unknown steps stay blue. */
interface Tone {
  pill: string;
  bar: string;
}

const TONES: Record<string, Tone> = {
  intake: { pill: 'bg-slate-100 text-slate-700', bar: 'bg-slate-400' },
  inspection: { pill: 'bg-violet-100 text-violet-800', bar: 'bg-violet-500' },
  estimate: { pill: 'bg-amber-100 text-amber-800', bar: 'bg-amber-500' },
  approval: { pill: 'bg-orange-100 text-orange-800', bar: 'bg-orange-500' },
  repair: { pill: 'bg-blue-100 text-blue-800', bar: 'bg-blue-500' },
  testing: { pill: 'bg-cyan-100 text-cyan-800', bar: 'bg-cyan-500' },
  handover: { pill: 'bg-emerald-100 text-emerald-800', bar: 'bg-emerald-500' },
  cancelled: { pill: 'bg-red-100 text-red-800', bar: 'bg-red-400' },
};

const FALLBACK: Tone = { pill: 'bg-primary/10 text-primary', bar: 'bg-primary' };

export const stageTone = (key: string): Tone => TONES[key] ?? FALLBACK;
