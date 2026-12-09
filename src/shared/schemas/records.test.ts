import { describe, expect, it } from 'vitest';
import {
  ApprovalSchema,
  EstimateSchema,
  HandoverSchema,
  InspectionSchema,
  RepairSchema,
  TestSchema,
} from './records';

const ticketId = '7b3f8f0a-3a1e-4c39-9b6e-0f6f2b0c9d11';

describe('record schemas', () => {
  it('needs findings', () => {
    expect(InspectionSchema.safeParse({ ticketId, findings: '   ' }).success).toBe(false);
  });
  it('accepts an amount that fits the currency', () => {
    expect(EstimateSchema.parse({ ticketId, amount: '12.500', currency: 'kwd' }).currency).toBe('KWD');
    expect(EstimateSchema.safeParse({ ticketId, amount: '0', currency: 'AED' }).success).toBe(true);
  });
  it('refuses a bad amount or currency without throwing', () => {
    for (const bad of [
      { amount: '12.500', currency: 'AED' },
      { amount: '-5', currency: 'AED' },
      { amount: '', currency: 'AED' },
      { amount: '10', currency: 'ZZ' },
      { amount: '10', currency: 'QQQ' },
    ]) {
      expect(EstimateSchema.safeParse({ ticketId, ...bad }).success).toBe(false);
    }
  });
  it('needs a name and a real date and time for a decision', () => {
    const base = { ticketId, estimateId: ticketId, decision: 'approved' };
    expect(
      ApprovalSchema.safeParse({ ...base, decidedByName: 'Sam', decidedAt: '2026-03-05T10:00' }).success,
    ).toBe(true);
    expect(
      ApprovalSchema.safeParse({ ...base, decidedByName: '', decidedAt: '2026-03-05T10:00' }).success,
    ).toBe(false);
    expect(
      ApprovalSchema.safeParse({ ...base, decidedByName: 'Sam', decidedAt: '2026-02-30T10:00' }).success,
    ).toBe(false);
  });
});

describe('repair, test and handover schemas', () => {
  it('needs repair notes, a test outcome and a collector', () => {
    expect(RepairSchema.safeParse({ ticketId, notes: ' ' }).success).toBe(false);
    expect(TestSchema.safeParse({ ticketId }).success).toBe(false);
    expect(TestSchema.safeParse({ ticketId, outcome: 'passed' }).success).toBe(true);
    expect(
      HandoverSchema.safeParse({ ticketId, collectedByName: '', collectedAt: '2026-03-05T10:00' }).success,
    ).toBe(false);
  });
});
