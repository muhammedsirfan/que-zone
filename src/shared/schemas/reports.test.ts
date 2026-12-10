import { describe, expect, it } from 'vitest';
import { ReportRangeSchema } from './reports';

describe('ReportRangeSchema', () => {
  it('keeps real dates', () => {
    expect(ReportRangeSchema.parse({ from: '2026-01-01', to: '2026-01-31' })).toEqual({
      from: '2026-01-01',
      to: '2026-01-31',
    });
  });

  it('drops anything typed into the address that is not a date, instead of failing', () => {
    expect(ReportRangeSchema.parse({ from: 'garbage', to: 'xyz' })).toEqual({});
    expect(ReportRangeSchema.parse({ from: ['2026-01-01', 'x'], to: '' })).toEqual({});
  });
});
