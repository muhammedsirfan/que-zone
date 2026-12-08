import { describe, expect, it } from 'vitest';
import { GUARD_PARAMS } from './guard-keys';
import { GUARDS } from './guards';

describe('guard registry', () => {
  it('implements exactly the keys that workflow rows may use', () => {
    expect(Object.keys(GUARDS).sort()).toEqual(Object.keys(GUARD_PARAMS).sort());
  });
});
