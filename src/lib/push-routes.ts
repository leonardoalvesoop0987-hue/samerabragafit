const notificationRoutePaths: Record<string, string> = {
  '/(student)/training': '/training',
  '/student-invoices': '/student-invoices',
  '/assessments': '/assessments',
  '/(coach)/feedbacks': '/feedbacks',
  '/privacy': '/privacy',
};

export const allowedPushPaths = [
  '/training',
  '/student-invoices',
  '/assessments',
  '/feedbacks',
  '/privacy',
  '/notifications',
] as const;

export function pushPathForNotificationRoute(route: string): string {
  if (isTrainingDetailPath(route)) return route;
  return notificationRoutePaths[route] ?? '/notifications';
}

function isTrainingDetailPath(path: unknown): path is string {
  return typeof path === 'string' && /^\/training-session-detail\?sessionId=[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(path);
}

export function isAllowedPushPath(path: unknown): path is string {
  return isTrainingDetailPath(path) || (typeof path === 'string' && allowedPushPaths.includes(path as (typeof allowedPushPaths)[number]));
}
