export {
  actorTypeOf,
  assertCan,
  assertCanOnTicket,
  listMemberIdsWithGrant,
  listRoles,
  loadGrants,
  loadPermissionMap,
  type Grants,
} from './permissions.service';
export type { ActorContext } from './types';
export {
  can,
  scopeOf,
  type PermissionKey,
  type PermissionMap,
  type PermissionSubject,
  type Resource,
  type Scope,
} from '@/shared/permissions/can';
