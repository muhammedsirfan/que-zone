/** Steps are told apart by name and by the step bar, not by colour. Only a cancelled ticket is marked. */
interface Tone {
  pill: string;
  bar: string;
}

const NEUTRAL: Tone = { pill: 'bg-muted text-foreground', bar: 'bg-primary' };
const CANCELLED: Tone = { pill: 'bg-muted text-destructive', bar: 'bg-destructive/60' };

export const stageTone = (key: string): Tone => (key === 'cancelled' ? CANCELLED : NEUTRAL);
