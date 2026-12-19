export type UserRole = 'super_admin' | 'admin' | 'user';

export function getHomePathForRole(role?: UserRole | string | null): string {
  switch (role) {
    case 'admin':
    case 'super_admin':
      return '/admin';
    case 'user':
    default:
      return '/dashboard';
  }
}
