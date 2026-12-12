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
  return notificationRoutePaths[route] ?? '/notifications';
}

export function isAllowedPushPath(path: unknown): path is (typeof allowedPushPaths)[number] {
  return typeof path === 'string' && allowedPushPaths.includes(path as (typeof allowedPushPaths)[number]);
}
