import { describe, expect, it } from 'vitest';
import { dashboardViews } from '@/shared/domain/dashboard';
import { DEFAULT_ROLE_PERMISSIONS, type DefaultRoleKey } from './roles';

const as = (role: DefaultRoleKey) => ({ userId: 'u1', permissions: DEFAULT_ROLE_PERMISSIONS[role] });

/** The home page picks views from permissions (spec §5.3); the default roles must land on the intended ones. */
describe('which dashboard each default role sees', () => {
  it('follows the default roles', () => {
    expect(dashboardViews(as('reception'))).toEqual({
      frontDesk: true,
      myJobs: false,
      shopFloor: false,
      health: false,
    });
    expect(dashboardViews(as('technician'))).toMatchObject({
      frontDesk: false,
      myJobs: true,
      shopFloor: false,
    });
    expect(dashboardViews(as('manager'))).toMatchObject({ frontDesk: false, myJobs: false, shopFloor: true });
    expect(dashboardViews(as('admin'))).toMatchObject({ shopFloor: true, health: true });
  });
});
