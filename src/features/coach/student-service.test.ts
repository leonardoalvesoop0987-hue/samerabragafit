import { describe, expect, it, jest } from '@jest/globals';
import type { SupabaseClient } from '@supabase/supabase-js';

import { createInviteRequestId, createStudentInvite, reissueStudentInvite } from './student-service';

type WorkspaceQuery = {
  select: (columns: string) => WorkspaceQuery;
  eq: (column: string, value: string) => WorkspaceQuery;
  maybeSingle: () => Promise<{ data: { id: string }; error: null }>;
};

function clientWithWorkspace(rpcResult: unknown) {
  const query: WorkspaceQuery = {
    select: () => query,
    eq: () => query,
    maybeSingle: async () => ({ data: { id: 'workspace-1' }, error: null }),
  };
  const rpc = jest.fn((functionName: string, parameters: Record<string, unknown>) => {
    void functionName;
    void parameters;
    return Promise.resolve(rpcResult);
  });
  const client = {
    from: jest.fn(() => query),
    rpc,
  } as unknown as SupabaseClient;
  return { client, rpc };
}

describe('student invitation service', () => {
  it('creates the student and invite through one idempotent transaction RPC', async () => {
    const { client, rpc } = clientWithWorkspace({
      data: [{ student_id: 'student-1', invite_id: 'invite-1', token: 'secret', expires_at: '2026-12-12T00:00:00Z', created: true }],
      error: null,
    });

    const result = await createStudentInvite(client, 'coach-1', { name: '  Ana  ', email: ' ANA@EXAMPLE.TEST ', phone: ' 123 ' }, 'request-1');

    expect(result).toEqual({
      studentId: 'student-1', inviteId: 'invite-1', token: 'secret',
      expiresAt: '2026-12-12T00:00:00Z', created: true, replayed: false, existing: false,
    });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('create_student_invite_request', {
      target_workspace: 'workspace-1', client_request_id: 'request-1',
      student_name: 'Ana', student_email: 'ana@example.test', student_phone: '123',
    });
    expect(rpc).not.toHaveBeenCalledWith('create_student', expect.anything());
    expect(rpc).not.toHaveBeenCalledWith('create_student_invite', expect.anything());
  });

  it('surfaces an idempotent retry without returning another token', async () => {
    const { client } = clientWithWorkspace({
      data: [{ student_id: 'student-1', invite_id: 'invite-1', token: null, expires_at: '2026-12-12T00:00:00Z', created: false, replayed: true, existing: false }],
      error: null,
    });

    const result = await createStudentInvite(client, 'coach-1', { name: 'Ana', email: 'ana@example.test' }, 'request-1');

    expect(result.studentId).toBe('student-1');
    expect(result.token).toBeNull();
    expect(result.replayed).toBe(true);
  });

  it('uses a separate authorized RPC for intentional reissue', async () => {
    const { client, rpc } = clientWithWorkspace({
      data: [{ invite_id: 'invite-2', token: 'new-secret', expires_at: '2026-12-12T00:00:00Z' }],
      error: null,
    });

    await expect(reissueStudentInvite(client, 'student-1')).resolves.toEqual({
      inviteId: 'invite-2', token: 'new-secret', expiresAt: '2026-12-12T00:00:00Z',
    });
    expect(rpc).toHaveBeenCalledWith('create_student_invite', { target_student: 'student-1' });
  });

  it('generates a UUID request key for the database idempotency constraint', () => {
    expect(createInviteRequestId()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  });
});
