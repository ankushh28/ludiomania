import { describe, expect, it } from 'vitest';
import { PERMISSIONS, can, isStaff, normalizeRole } from '../src/permissions';

describe('roles and permissions', () => {
  it('gives admins everything and users nothing', () => {
    for (const p of PERMISSIONS) {
      expect(can('admin', p)).toBe(true);
      expect(can('user', p)).toBe(false);
    }
  });

  it('lets moderators handle reports and bans but not money, tournaments, logs or roles', () => {
    expect(can('moderator', 'reports.review')).toBe(true);
    expect(can('moderator', 'users.ban')).toBe(true);
    expect(can('moderator', 'users.list')).toBe(true);
    for (const p of ['economy.grant', 'tournaments.manage', 'announcements.manage', 'catalog.manage', 'logs.view', 'roles.manage'] as const) expect(can('moderator', p)).toBe(false);
  });

  it('treats unknown or missing roles as plain users', () => {
    expect(normalizeRole('superuser')).toBe('user');
    expect(normalizeRole(undefined)).toBe('user');
    expect(can(undefined, 'stats.view')).toBe(false);
    expect(isStaff('moderator')).toBe(true);
    expect(isStaff('user')).toBe(false);
  });
});
