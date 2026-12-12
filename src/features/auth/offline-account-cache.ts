export const confirmedAreaMaxAgeMs = 30 * 24 * 60 * 60 * 1000;

export function isFreshConfirmedStudentArea(
  record: unknown,
  userId: string,
  sessionExpiresAt: number | undefined,
  now = Date.now(),
) {
  if (!userId || !sessionExpiresAt || sessionExpiresAt <= Math.floor(now / 1000)) return false;
  if (!record || typeof record !== 'object') return false;
  const cached = record as { userId?: unknown; area?: unknown; confirmedAt?: unknown };
  return cached.userId === userId
    && cached.area === 'student'
    && typeof cached.confirmedAt === 'number'
    && cached.confirmedAt <= now
    && now - cached.confirmedAt <= confirmedAreaMaxAgeMs;
}
