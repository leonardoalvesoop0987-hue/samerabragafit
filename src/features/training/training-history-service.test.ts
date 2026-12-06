import { describe, expect, it, jest } from '@jest/globals';
import type { SupabaseClient } from '@supabase/supabase-js';

import { countSessionsInLastDays, updateTrainingSessionFeedback } from './training-history-service';

describe('training history and feedback service', () => {
  it('counts only sessions inside the requested rolling window', () => {
    const now = new Date('2026-12-05T12:00:00.000Z');
    const sessions = [
      { ended_at: '2026-12-05T11:00:00.000Z' },
      { ended_at: '2026-12-01T12:00:00.000Z' },
      { ended_at: '2026-11-28T11:59:59.000Z' },
      { ended_at: '2026-12-06T11:00:00.000Z' },
      { ended_at: 'invalid-date' },
    ];

    expect(countSessionsInLastDays(sessions, now, 7)).toBe(2);
  });

  it('sends a trimmed response and explicit resolution state to the scoped RPC', async () => {
    const rpc = jest.fn((functionName: string, parameters: Record<string, unknown>) => {
      void functionName;
      void parameters;
      return Promise.resolve({ data: [{ session_id: 'session-1' }], error: null });
    });
    const client = { rpc } as unknown as SupabaseClient;

    await updateTrainingSessionFeedback(client, 'session-1', '  Muito bom!  ', true);

    expect(rpc).toHaveBeenCalledWith('update_training_session_feedback', {
      target_session: 'session-1',
      reply_text: 'Muito bom!',
      mark_resolved: true,
    });
  });
});
