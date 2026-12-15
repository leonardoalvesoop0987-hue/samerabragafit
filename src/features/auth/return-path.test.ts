import { describe, expect, it } from '@jest/globals';

import { safeEmailCallbackPath, safePostLoginPath } from './return-path';

describe('safePostLoginPath', () => {
  it.each(['/finance', '/team', '/coach-settings'])('allows %s for the coach', (path) => {
    expect(safePostLoginPath(path, 'coach')).toBe(path);
  });

  it.each(['/finance', '/team', '/coach-settings'])('keeps %s exclusive to the coach', (path) => {
    expect(safePostLoginPath(path, 'student')).toBeNull();
  });

  it.each(['/notifications', '/assessments', '/files'])('allows the shared route %s to both areas', (path) => {
    expect(safePostLoginPath(path, 'coach')).toBe(path);
    expect(safePostLoginPath(path, 'student')).toBe(path);
  });

  it('rejects external, malformed, and unlisted destinations', () => {
    expect(safePostLoginPath('https://example.invalid', 'coach')).toBeNull();
    expect(safePostLoginPath('//example.invalid', 'coach')).toBeNull();
    expect(safePostLoginPath('/finance?next=https://example.invalid', 'coach')).toBeNull();
    expect(safePostLoginPath('/unlisted', 'coach')).toBeNull();
  });
});

describe('safeEmailCallbackPath', () => {
  it('preserves its explicit callback allowlist', () => {
    expect(safeEmailCallbackPath('/student-settings')).toBe('/student-settings');
    expect(safeEmailCallbackPath('/finance')).toBeNull();
    expect(safeEmailCallbackPath('/notifications')).toBeNull();
  });
});
