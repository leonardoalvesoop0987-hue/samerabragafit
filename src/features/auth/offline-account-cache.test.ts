import { describe, expect, it } from '@jest/globals';

import { isFreshConfirmedStudentArea } from './offline-account-cache';

const now = Date.parse('2026-12-12T12:00:00Z');
const expiresAt = Math.floor(now / 1000) + 60;
const record = { userId: 'student-a', area: 'student', confirmedAt: now - 1000 };

describe('offline student access cache', () => {
  it('accepts a fresh student confirmation for the matching, unexpired session', () => {
    expect(isFreshConfirmedStudentArea(record, 'student-a', expiresAt, now)).toBe(true);
  });

  it('does not share the cached account area with another user', () => {
    expect(isFreshConfirmedStudentArea(record, 'student-b', expiresAt, now)).toBe(false);
  });

  it('rejects an expired session or an old area confirmation', () => {
    const staleRecord = { ...record, confirmedAt: now - 31 * 24 * 60 * 60 * 1000 };
    expect(isFreshConfirmedStudentArea(record, 'student-a', Math.floor(now / 1000), now)).toBe(false);
    expect(isFreshConfirmedStudentArea(staleRecord, 'student-a', expiresAt, now)).toBe(false);
  });

  it('rejects malformed records and cached coach areas', () => {
    expect(isFreshConfirmedStudentArea(null, 'student-a', expiresAt, now)).toBe(false);
    expect(isFreshConfirmedStudentArea({ ...record, area: 'coach' }, 'student-a', expiresAt, now)).toBe(false);
  });
});
