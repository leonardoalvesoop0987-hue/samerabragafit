import { describe, expect, it, jest } from '@jest/globals';
import type { SQLiteDatabase } from 'expo-sqlite';
import type { SupabaseClient } from '@supabase/supabase-js';

import {
  createTrainingSessionDraft,
  finishTrainingSession,
  loadTrainingSessionForResume,
  recoverTrainingSessionDraft,
  resolveTrainingSessionConflict,
  resumeTrainingSession,
  syncPendingTrainingSessions,
  toTrainingSessionPayload,
  updateTrainingSessionSet,
  type ServerSessionResult,
  type TrainingSessionDraft,
  type TrainingSessionOutboxEntry,
  type TrainingSessionPayload,
  type TrainingSessionStorage,
} from './training-session-offline';
import type { StudentTrainingRoutine } from './training-service';
import { createSQLiteTrainingSessionStorage } from './training-session-sqlite';

const routine: StudentTrainingRoutine = {
  routineId: 'routine-1', versionId: 'version-1', version: 3, title: 'Treino A', notes: '', publishedAt: '2026-12-05T12:00:00.000Z',
  items: [{
    id: 'item-1', position: 1, exerciseId: 'exercise-1', exerciseName: 'Agachamento', instructions: '',
    sets: 2, reps: '10', load: '20 kg', restSeconds: 60, mediaId: null, mediaProvider: null, mediaUrl: null, mediaVideoId: null,
  }],
};

class MemoryTrainingSessionStorage implements TrainingSessionStorage {
  readonly drafts = new Map<string, TrainingSessionDraft>();
  readonly outbox = new Map<string, TrainingSessionOutboxEntry>();

  private key(userId: string, sessionId: string) { return `${userId}:${sessionId}`; }

  async saveDraft(userId: string, draft: TrainingSessionDraft) {
    if (userId !== draft.userId) throw new Error('account mismatch');
    this.drafts.set(this.key(userId, draft.sessionId), draft);
  }

  async getDraft(userId: string, sessionId: string) {
    return this.drafts.get(this.key(userId, sessionId)) ?? null;
  }

  async loadRecoverable(userId: string) {
    const draft = [...this.drafts.values()].find((item) => item.userId === userId && ['active', 'paused'].includes(item.status));
    if (!draft) return null;
    const recovery = recoverTrainingSessionDraft(draft, '2026-12-05T12:05:00.000Z');
    this.drafts.set(this.key(userId, draft.sessionId), recovery.draft);
    return recovery;
  }

  async enqueue(userId: string, draft: TrainingSessionDraft, payload: TrainingSessionPayload) {
    const key = this.key(userId, draft.sessionId);
    const existing = this.outbox.get(key);
    if (existing) {
      if (existing.idempotencyKey !== draft.idempotencyKey || JSON.stringify(existing.payload) !== JSON.stringify(payload)) {
        throw new Error('idempotency mismatch');
      }
      return { alreadyQueued: true };
    }
    this.drafts.set(key, draft);
    this.outbox.set(key, {
      userId, sessionId: draft.sessionId, idempotencyKey: draft.idempotencyKey, payload,
      status: 'pending', attempts: 0, serverPayloadHash: null, serverSnapshot: null, createdAt: draft.endedAt ?? draft.updatedAt,
    });
    return { alreadyQueued: false };
  }

  async getOutbox(userId: string, sessionId: string) { return this.outbox.get(this.key(userId, sessionId)) ?? null; }
  async listOutbox(userId: string) { return [...this.outbox.values()].filter((entry) => entry.userId === userId); }

  async recordAttempt(userId: string, sessionId: string) {
    const key = this.key(userId, sessionId);
    const entry = this.outbox.get(key);
    if (entry) this.outbox.set(key, { ...entry, attempts: entry.attempts + 1 });
  }

  async recordFailure() {}

  async markConflict(userId: string, sessionId: string, result: ServerSessionResult) {
    const key = this.key(userId, sessionId);
    const entry = this.outbox.get(key);
    if (entry) this.outbox.set(key, { ...entry, status: 'conflict', serverPayloadHash: result.server_payload_hash, serverSnapshot: result.server_snapshot });
  }

  async acknowledge(userId: string, sessionId: string, result: ServerSessionResult) {
    const key = this.key(userId, sessionId);
    const draft = this.drafts.get(key);
    if (draft) this.drafts.set(key, { ...draft, status: 'synced', updatedAt: result.accepted_at });
    this.outbox.delete(key);
  }

  async applyServerSnapshot(userId: string, sessionId: string, payload: TrainingSessionPayload) {
    const key = this.key(userId, sessionId);
    const entry = this.outbox.get(key);
    const draft = this.drafts.get(key);
    if (entry && draft) {
      this.drafts.set(key, {
        ...draft, ...payload, status: 'synced', resultStatus: payload.status,
        activeDurationSeconds: payload.durationSeconds, endedAt: payload.endedAt, updatedAt: payload.endedAt,
      });
    }
    this.outbox.delete(key);
  }

  async clearAccount(userId: string) {
    for (const [key, draft] of this.drafts) if (draft.userId === userId) this.drafts.delete(key);
    for (const [key, entry] of this.outbox) if (entry.userId === userId) this.outbox.delete(key);
  }
}

function completedDraft(userId = 'student-1') {
  let draft = createTrainingSessionDraft(userId, routine, '2026-12-05T12:00:00.000Z');
  for (const set of draft.sets) {
    draft = updateTrainingSessionSet(draft, set.setId, { actualReps: '10', actualLoad: '20 kg', completed: true }, '2026-12-05T12:00:10.000Z');
  }
  return finishTrainingSession(draft, false, '2026-12-05T12:01:00.000Z');
}

function serverResult(status: ServerSessionResult['sync_status'], payload: TrainingSessionPayload, hash = 'a'.repeat(64)): ServerSessionResult {
  return { sync_status: status, session_id: 'session-server', server_payload_hash: hash, accepted_at: '2026-12-05T12:02:00.000Z', server_snapshot: payload };
}

function fakeClient(rpc: ReturnType<typeof jest.fn>) {
  return { rpc } as unknown as SupabaseClient;
}

describe('offline training session contracts', () => {
  it('recovers a process-interrupted session as paused without counting app-closed time', () => {
    const active = {
      ...createTrainingSessionDraft('student-1', routine, '2026-12-05T12:00:00.000Z'),
      activeDurationSeconds: 44,
      lastResumedAt: '2026-12-05T12:00:44.000Z',
    };

    const recovered = recoverTrainingSessionDraft(active, '2026-12-05T12:05:00.000Z');

    expect(recovered.wasInterrupted).toBe(true);
    expect(recovered.draft.status).toBe('paused');
    expect(recovered.draft.interrupted).toBe(true);
    expect(recovered.draft.activeDurationSeconds).toBe(44);
    expect(resumeTrainingSession(recovered.draft, '2026-12-05T12:06:00.000Z').pausedSeconds).toBe(60);
  });

  it('maps a durable outbox conflict back to its local draft after storage reopens', async () => {
    const userId = 'student-1';
    const conflictDraft = completedDraft(userId);
    const localPayload = toTrainingSessionPayload(conflictDraft);
    const serverPayload = { ...localPayload, studentNote: 'feedback da cópia no servidor' };
    const storedOutboxRow = {
      user_id: userId,
      session_id: conflictDraft.sessionId,
      idempotency_key: conflictDraft.idempotencyKey,
      payload_json: JSON.stringify(localPayload),
      status: 'pending' as 'pending' | 'conflict',
      attempts: 1,
      server_payload_hash: null as string | null,
      server_snapshot_json: null as string | null,
      created_at: '2026-12-05T12:01:00.000Z',
    };
    const storedDraftRow = { payload_json: JSON.stringify(conflictDraft) };
    const database = {
      async getFirstAsync(query: string) {
        if (query.includes('FROM training_session_outbox')) return storedOutboxRow;
        return query.includes('SELECT payload_json FROM training_session_drafts') ? storedDraftRow : null;
      },
      async getAllAsync() {
        return [storedOutboxRow];
      },
      async runAsync(_query: string, ...values: unknown[]) {
        storedOutboxRow.status = 'conflict';
        storedOutboxRow.server_payload_hash = String(values[0]);
        storedOutboxRow.server_snapshot_json = String(values[1]);
      },
    } as unknown as SQLiteDatabase;
    const beforeRestart = createSQLiteTrainingSessionStorage(database, 'web');
    await beforeRestart.markConflict(
      userId,
      conflictDraft.sessionId,
      serverResult('conflict', serverPayload, 'b'.repeat(64)),
    );

    const reopenedStorage = createSQLiteTrainingSessionStorage(database, 'web');
    const restored = await loadTrainingSessionForResume(reopenedStorage, userId);
    const restoredOutbox = await reopenedStorage.getOutbox(userId, conflictDraft.sessionId);

    expect(restored.draft?.sessionId).toBe(conflictDraft.sessionId);
    expect(restored.draft?.status).toBe('queued');
    expect(restored.draft?.studentNote).toBe(localPayload.studentNote);
    expect(restored.conflictSessionId).toBe(conflictDraft.sessionId);
    expect(restored.pendingSessions).toHaveLength(1);
    expect(restoredOutbox?.status).toBe('conflict');
    expect(restoredOutbox?.serverSnapshot?.studentNote).toBe('feedback da cópia no servidor');
  });

  it('prefers an active or paused draft before an outbox session', async () => {
    const storage = new MemoryTrainingSessionStorage();
    const activeDraft = createTrainingSessionDraft('student-1', routine, '2026-12-05T12:03:00.000Z');
    const conflictDraft = completedDraft('student-1');
    const conflictPayload = toTrainingSessionPayload(conflictDraft);
    await storage.saveDraft(activeDraft.userId, activeDraft);
    await storage.enqueue(conflictDraft.userId, conflictDraft, conflictPayload);
    await storage.markConflict(
      conflictDraft.userId,
      conflictDraft.sessionId,
      serverResult('conflict', { ...conflictPayload, studentNote: 'cópia do servidor' }, 'b'.repeat(64)),
    );

    const restored = await loadTrainingSessionForResume(storage, activeDraft.userId);

    expect(restored.draft?.sessionId).toBe(activeDraft.sessionId);
    expect(restored.draft?.status).toBe('paused');
    expect(restored.wasInterrupted).toBe(true);
    expect(restored.conflictSessionId).toBe(conflictDraft.sessionId);
  });

  it('queues the same completed snapshot once and rejects changed data under the same session key', async () => {
    const storage = new MemoryTrainingSessionStorage();
    const draft = completedDraft();
    const payload = toTrainingSessionPayload(draft);

    await expect(storage.enqueue(draft.userId, draft, payload)).resolves.toEqual({ alreadyQueued: false });
    await expect(storage.enqueue(draft.userId, draft, payload)).resolves.toEqual({ alreadyQueued: true });
    expect((await storage.listOutbox(draft.userId))).toHaveLength(1);
    await expect(storage.enqueue(draft.userId, draft, { ...payload, studentNote: 'mudou depois de enviar' })).rejects.toThrow('idempotency mismatch');
  });

  it('keeps the queue after a lost response and resends the same idempotency key', async () => {
    const storage = new MemoryTrainingSessionStorage();
    const draft = completedDraft();
    const payload = toTrainingSessionPayload(draft);
    await storage.enqueue(draft.userId, draft, payload);

    const rpc = jest.fn((functionName: string, parameters: Record<string, unknown>) => {
      void functionName;
      void parameters;
      return Promise.resolve({ data: null as unknown, error: null as unknown });
    })
      .mockResolvedValueOnce({ data: null, error: { message: 'network timeout after commit' } })
      .mockResolvedValueOnce({ data: [serverResult('already_synced', payload)], error: null });
    const client = fakeClient(rpc);

    await expect(syncPendingTrainingSessions(storage, client, draft.userId)).resolves.toEqual({ attempted: 1, synced: 0, conflicts: 0, failed: 1 });
    expect(await storage.getOutbox(draft.userId, draft.sessionId)).not.toBeNull();
    await expect(syncPendingTrainingSessions(storage, client, draft.userId)).resolves.toEqual({ attempted: 1, synced: 1, conflicts: 0, failed: 0 });
    expect(rpc.mock.calls[1][1]).toEqual(rpc.mock.calls[0][1]);
    expect(await storage.getOutbox(draft.userId, draft.sessionId)).toBeNull();
    expect((await storage.getDraft(draft.userId, draft.sessionId))?.status).toBe('synced');
  });

  it('preserves both copies until the student explicitly resolves a conflict', async () => {
    const storage = new MemoryTrainingSessionStorage();
    const draft = completedDraft();
    const localPayload = toTrainingSessionPayload(draft);
    const serverPayload = { ...localPayload, studentNote: 'feedback já salvo no servidor' };
    await storage.enqueue(draft.userId, draft, localPayload);

    const rpc = jest.fn((functionName: string, parameters: Record<string, unknown>) => {
      void functionName;
      void parameters;
      return Promise.resolve({ data: null as unknown, error: null as unknown });
    })
      .mockResolvedValueOnce({ data: [serverResult('conflict', serverPayload, 'b'.repeat(64))], error: null })
      .mockResolvedValueOnce({ data: [serverResult('resolved', localPayload, 'c'.repeat(64))], error: null });
    const client = fakeClient(rpc);

    await expect(syncPendingTrainingSessions(storage, client, draft.userId)).resolves.toEqual({ attempted: 1, synced: 0, conflicts: 1, failed: 0 });
    expect((await storage.getOutbox(draft.userId, draft.sessionId))?.status).toBe('conflict');
    await expect(resolveTrainingSessionConflict(storage, client, draft.userId, draft.sessionId, 'keep_local')).resolves.toBe('kept_local');
    expect(rpc.mock.calls[1][1]).toMatchObject({ expected_server_hash: 'b'.repeat(64) });
    expect(await storage.getOutbox(draft.userId, draft.sessionId)).toBeNull();
  });

  it('applies the server snapshot only after choosing to keep the server copy', async () => {
    const storage = new MemoryTrainingSessionStorage();
    const draft = completedDraft();
    const localPayload = toTrainingSessionPayload(draft);
    const serverPayload = { ...localPayload, studentNote: 'cópia do servidor' };
    await storage.enqueue(draft.userId, draft, localPayload);
    const rpc = jest.fn(() => Promise.resolve({
      data: [serverResult('conflict', serverPayload)], error: null,
    }));
    const client = fakeClient(rpc);
    await syncPendingTrainingSessions(storage, client, draft.userId);

    await expect(resolveTrainingSessionConflict(storage, client, draft.userId, draft.sessionId, 'keep_server')).resolves.toBe('kept_server');
    expect((await storage.getDraft(draft.userId, draft.sessionId))?.studentNote).toBe('cópia do servidor');
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it('clears only the signing-out account from local drafts and outbox', async () => {
    const storage = new MemoryTrainingSessionStorage();
    const first = completedDraft('student-1');
    const second = completedDraft('student-2');
    await storage.enqueue(first.userId, first, toTrainingSessionPayload(first));
    await storage.enqueue(second.userId, second, toTrainingSessionPayload(second));

    await storage.clearAccount('student-1');

    expect(await storage.listOutbox('student-1')).toHaveLength(0);
    expect(await storage.getDraft('student-1', first.sessionId)).toBeNull();
    expect(await storage.listOutbox('student-2')).toHaveLength(1);
    expect(await storage.getDraft('student-2', second.sessionId)).not.toBeNull();
  });
});

it('compartilha o envio simultâneo da mesma conta', async () => {
  const storage = new MemoryTrainingSessionStorage();
  const draft = completedDraft('student-concurrent');
  const payload = toTrainingSessionPayload(draft);
  await storage.enqueue(draft.userId, draft, payload);
  const rpc = jest.fn(() => Promise.resolve({ data: [serverResult('synced', payload)], error: null }));
  const client = fakeClient(rpc);
  const [first, second] = await Promise.all([
    syncPendingTrainingSessions(storage, client, draft.userId),
    syncPendingTrainingSessions(storage, client, draft.userId),
  ]);
  expect(first).toEqual(second);
  expect(rpc).toHaveBeenCalledTimes(1);
});
