import { describe, expect, it } from 'vitest';
import { IntakeSchema } from './tickets';

const base = {
  serviceTypeId: '3f0e8f5e-6b0a-4e7a-9d2e-1c1b2a3d4e5f',
  itemType: 'Laptop',
  problemDescription: 'No power',
};

describe('IntakeSchema', () => {
  it('turns empty optional fields into undefined', () => {
    const parsed = IntakeSchema.parse({
      ...base,
      phone: '0501234567',
      fullName: 'Sam',
      email: '',
      itemBrand: '',
      expectedDate: '',
      assignedTechnicianId: '',
    });
    expect(parsed.email).toBeUndefined();
    expect(parsed.expectedDate).toBeUndefined();
    expect(parsed.assignedTechnicianId).toBeUndefined();
    expect(parsed.priority).toBe('normal');
  });
  it('needs a name and phone only for a new customer', () => {
    expect(IntakeSchema.safeParse(base).success).toBe(false);
    expect(IntakeSchema.safeParse({ ...base, customerId: base.serviceTypeId }).success).toBe(true);
  });
  it('rejects a malformed expected date', () => {
    expect(
      IntakeSchema.safeParse({ ...base, customerId: base.serviceTypeId, expectedDate: '5/3' }).success,
    ).toBe(false);
  });
});
