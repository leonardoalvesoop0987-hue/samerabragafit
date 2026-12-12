import { describe, expect, it } from '@jest/globals';

import { isAllowedPushPath, pushPathForNotificationRoute } from './push-routes';

describe('push notification routes', () => {
  it('maps stored notification routes to direct app paths', () => {
    expect(pushPathForNotificationRoute('/(student)/training')).toBe('/training');
    expect(pushPathForNotificationRoute('/(coach)/feedbacks')).toBe('/feedbacks');
    expect(pushPathForNotificationRoute('/student-invoices')).toBe('/student-invoices');
  });

  it('falls back to the notification inbox for unknown or external routes', () => {
    expect(pushPathForNotificationRoute('https://example.invalid')).toBe('/notifications');
    expect(pushPathForNotificationRoute('//example.invalid')).toBe('/notifications');
  });

  it('allows only the known internal destinations', () => {
    expect(isAllowedPushPath('/assessments')).toBe(true);
    expect(isAllowedPushPath('/notifications')).toBe(true);
    expect(isAllowedPushPath('//example.invalid')).toBe(false);
    expect(isAllowedPushPath('/login?token=secret')).toBe(false);
  });
});
