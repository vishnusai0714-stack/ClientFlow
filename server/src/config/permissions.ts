import type { Role } from '@prisma/client';

export const ROLES: readonly Role[] = ['ADMIN', 'MANAGER', 'EMPLOYEE'] as const;

/**
 * Permission map. Phase 1 uses the user-management permissions; Phase 2 adds
 * client and enquiry permissions. Later phases declare their own entries.
 */
export const PERMISSIONS = {
  'users:read': ['ADMIN'],
  'users:create': ['ADMIN'],
  'users:update': ['ADMIN'],
  'users:deactivate': ['ADMIN'],
  'settings:manage': ['ADMIN'],

  'clients:read': ['ADMIN', 'MANAGER', 'EMPLOYEE'],
  'clients:manage': ['ADMIN', 'MANAGER'],
  'clients:assign': ['ADMIN', 'MANAGER'],
  'clients:archive': ['ADMIN'],
  'clients:restore': ['ADMIN'],
  'enquiries:read': ['ADMIN', 'MANAGER', 'EMPLOYEE'],
  'enquiries:manage': ['ADMIN', 'MANAGER'],
  'enquiries:assign': ['ADMIN', 'MANAGER'],
  'enquiries:convert': ['ADMIN', 'MANAGER'],
  'enquiries:archive': ['ADMIN'],
  'enquiries:restore': ['ADMIN'],
  'follow-ups:read': ['ADMIN', 'MANAGER', 'EMPLOYEE'],
  'follow-ups:manage': ['ADMIN', 'MANAGER'],
  'follow-ups:assign': ['ADMIN', 'MANAGER'],
  'communications:read': ['ADMIN', 'MANAGER', 'EMPLOYEE'],
  'communications:manage': ['ADMIN', 'MANAGER'],
  'projects:read': ['ADMIN', 'MANAGER', 'EMPLOYEE'],
  'projects:manage': ['ADMIN', 'MANAGER'],
  'tasks:update': ['ADMIN', 'MANAGER', 'EMPLOYEE'],
  'team:assign': ['ADMIN', 'MANAGER'],
  'documents:read': ['ADMIN', 'MANAGER', 'EMPLOYEE'],
  'documents:upload': ['ADMIN', 'MANAGER', 'EMPLOYEE'],
  'documents:manage': ['ADMIN', 'MANAGER'],

  // Phase 6: analytics and report exports are scoped to the caller's data.
  'analytics:read': ['ADMIN', 'MANAGER', 'EMPLOYEE'],
  'reports:export': ['ADMIN', 'MANAGER', 'EMPLOYEE'],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export function roleHasPermission(role: Role, permission: Permission): boolean {
  return (PERMISSIONS[permission] as readonly Role[]).includes(role);
}

export function permissionsForRole(role: Role): Permission[] {
  return (Object.keys(PERMISSIONS) as Permission[]).filter((p) => roleHasPermission(role, p));
}
