import type { PermissionMap } from '@/shared/permissions/can';

/** Who is acting. Every service function takes this first (PLAN D3). */
export interface ActorContext {
  kind: 'user' | 'system' | 'agent' | 'customer';
  userId: string | null;
  businessId: string;
  roleKeys: readonly string[];
  permissions: PermissionMap;
  requestId: string;
}
