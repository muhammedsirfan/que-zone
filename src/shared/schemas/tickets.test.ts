import { describe, expect, it } from 'vitest';
import { IntakeSchema, ItemSchema, MAX_ITEMS } from './tickets';

const id = '3f0e8f5e-6b0a-4e7a-9d2e-1c1b2a3d4e5f';
const base = {
  serviceTypeId: id,
  items: [{ itemType: 'Laptop', problem: 'No power' }],
};

describe('IntakeSchema', () => {
  it('turns empty optional fields into undefined', () => {
    const parsed = IntakeSchema.parse({
      ...base,
      customerId: id,
      phone: '0501234567',
      fullName: 'Sam',
      email: '',
      expectedDate: '',
      assignedTechnicianId: '',
      intakeNote: ' ',
      items: [{ itemType: 'Laptop', brand: '', problem: 'No power' }],
    });
    expect(parsed.email).toBeUndefined();
    expect(parsed.expectedDate).toBeUndefined();
    expect(parsed.assignedTechnicianId).toBeUndefined();
    expect(parsed.intakeNote).toBeUndefined();
    expect(parsed.items[0]!.brand).toBeUndefined();
    expect(parsed.items[0]!.accessories).toEqual([]);
    expect(parsed.priority).toBe('normal');
  });
  it('needs a name, phone and email only for a new customer (Q157)', () => {
    expect(IntakeSchema.safeParse(base).success).toBe(false);
    const person = { ...base, phone: '0501234567', fullName: 'Sam' };
    const noEmail = IntakeSchema.safeParse(person);
    expect(noEmail.success).toBe(false);
    expect(noEmail.error!.issues.map((i) => i.path.join('.'))).toContain('email');
    expect(IntakeSchema.safeParse({ ...person, email: 'sam@example.com' }).success).toBe(true);
    expect(IntakeSchema.safeParse({ ...base, customerId: id }).success).toBe(true);
  });
  it('rejects a malformed expected date', () => {
    expect(IntakeSchema.safeParse({ ...base, customerId: id, expectedDate: '5/3' }).success).toBe(false);
  });
  it('needs one to ten items, and a problem for the first only', () => {
    const withItems = (items: unknown[]) => IntakeSchema.safeParse({ ...base, customerId: id, items });
    expect(withItems([]).success).toBe(false);
    expect(withItems(Array.from({ length: MAX_ITEMS + 1 }, () => base.items[0])).success).toBe(false);
    expect(withItems([{ itemType: 'Laptop' }]).success).toBe(false);
    expect(withItems([base.items[0], { itemType: 'Charger' }]).success).toBe(true);
  });
});

describe('ItemSchema', () => {
  it('drops blank and repeated accessories', () => {
    const item = ItemSchema.parse({ itemType: 'Laptop', accessories: ['Charger', ' ', 'Charger', 'Bag '] });
    expect(item.accessories).toEqual(['Charger', 'Bag']);
  });
  it('refuses too many or too long accessories', () => {
    expect(ItemSchema.safeParse({ itemType: 'x', accessories: ['a'.repeat(61)] }).success).toBe(false);
    expect(
      ItemSchema.safeParse({ itemType: 'x', accessories: Array.from({ length: 21 }, (_, i) => `a${i}`) })
        .success,
    ).toBe(false);
  });
});
