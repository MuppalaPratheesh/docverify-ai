import type { UserRole } from '../types/auth';

let suppressLoginRedirectFrom = false;

export function homePathForRole(role: UserRole): string {
  if (role === 'REVIEWER') {
    return '/reviewer/dashboard';
  }
  if (role === 'ADMIN') {
    return '/admin/dashboard';
  }
  return '/';
}

export function beginLogoutRedirect(): void {
  suppressLoginRedirectFrom = true;
}

export function isLogoutRedirect(): boolean {
  return suppressLoginRedirectFrom;
}

export function clearLogoutRedirect(): void {
  suppressLoginRedirectFrom = false;
}

export function resolvePostLoginPath(role: UserRole, from: string): string {
  const target = from && from !== '/login' ? from : homePathForRole(role);

  if (role === 'REVIEWER') {
    if (target.startsWith('/reviewer') && target !== '/reviewer/applications/new') {
      return target;
    }
    const applicantDetail = /^\/applications\/([^/]+)$/.exec(target);
    if (applicantDetail && applicantDetail[1] !== 'new') {
      return `/reviewer/applications/${applicantDetail[1]}`;
    }
    return '/reviewer/dashboard';
  }

  if (role === 'APPLICANT' && (target.startsWith('/reviewer') || target.startsWith('/admin'))) {
    return '/';
  }

  if (role === 'ADMIN' && (target === '/' || target === '/dashboard')) {
    return '/admin/dashboard';
  }

  return target;
}
