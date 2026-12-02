/** Staff roles and what each may do. Used by the server to enforce and by the admin UI to decide what to show. */
export type Role = 'user' | 'moderator' | 'admin';

export const PERMISSIONS = [
  'stats.view',
  'users.list',
  'users.ban',
  'reports.review',
  'matches.view',
  'logs.view',
  'economy.grant',
  'tournaments.manage',
  'announcements.manage',
  'catalog.manage',
  'roles.manage',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const MODERATOR: readonly Permission[] = ['stats.view', 'users.list', 'users.ban', 'reports.review', 'matches.view'];

export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  user: [],
  moderator: MODERATOR,
  admin: PERMISSIONS,
};

export const normalizeRole = (v: unknown): Role => (v === 'admin' || v === 'moderator' ? v : 'user');
export const isStaff = (role: unknown) => normalizeRole(role) !== 'user';
export const can = (role: unknown, permission: Permission) => ROLE_PERMISSIONS[normalizeRole(role)].includes(permission);
