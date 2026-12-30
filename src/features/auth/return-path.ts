import { isAllowedPushPath } from '@/lib/push-routes';
import type { AccountArea } from './account-area';

const postLoginRoutes = {
  '/painel': ['coach'],
  '/hoje': ['student'],
  '/training': ['student'],
  '/privacy': ['coach', 'student'],
  '/students': ['coach'],
  '/library': ['coach'],
  '/feedbacks': ['coach'],
  '/more': ['coach'],
  '/progress': ['student'],
  '/profile': ['student'],
  '/student-settings': ['student'],
  '/student-invoices': ['student'],
  '/assessments': ['coach', 'student'],
  '/files': ['coach', 'student'],
  '/notifications': ['coach', 'student'],
  '/finance': ['coach'],
  '/team': ['coach'],
  '/coach-settings': ['coach'],
} satisfies Record<string, readonly AccountArea[]>;

const callbackRoutes = new Set(['/student-settings', '/student-invoices', '/assessments', '/files']);
type SafeInternalRoute = keyof typeof postLoginRoutes;

function internalPath(value: string | null | undefined) {
  if (!value || value.length > 200 || !value.startsWith('/') || value.startsWith('//')) return null;
  try {
    const parsed = new URL(value, 'https://samera.invalid');
    if (parsed.origin !== 'https://samera.invalid' || parsed.search || parsed.hash) return null;
    return parsed.pathname;
  } catch {
    return null;
  }
}

export function safePostLoginPath(value: string | null | undefined, area: AccountArea) {
  if (typeof value === 'string' && isAllowedPushPath(value) && value.startsWith('/training-session-detail?')) {
    return area === 'coach' ? value : null;
  }
  const path = internalPath(value);
  if (!path || !Object.prototype.hasOwnProperty.call(postLoginRoutes, path)) return null;
  const permittedAreas: readonly AccountArea[] = postLoginRoutes[path as SafeInternalRoute];
  return permittedAreas.includes(area) ? path as SafeInternalRoute : null;
}

export function safeEmailCallbackPath(value: string | null | undefined) {
  const path = internalPath(value);
  return path && callbackRoutes.has(path) ? path as SafeInternalRoute : null;
}
