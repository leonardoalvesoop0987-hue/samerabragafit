import type { SupabaseClient } from '@supabase/supabase-js';

import type { StudentTrainingRoutine } from './training-service';

export type LocalSessionStatus = 'active' | 'paused' | 'queued' | 'synced';
export type SessionResultStatus = 'completed' | 'partial';
export type SessionConflictChoice = 'keep_local' | 'keep_server';

export type TrainingSessionSet = {
  setId: string;
  routineItemId: string;
  position: number;
  setNumber: number;
  exerciseName: string;
  prescribedReps: string;
  prescribedLoad: string;
  prescribedRestSeconds: number;
  actualReps: string;
  actualLoad: string;
  actualRestSeconds: number;
  completed: boolean;
  observation?: string;
  mediaProvider?: 'youtube' | 'mp4' | null;
  mediaUrl?: string | null;
  mediaVideoId?: string | null;
  demonstrationKind?: 'gif' | 'none' | 'media';
};

export type TrainingSessionDraft = {
  userId: string;
  sessionId: string;
  idempotencyKey: string;
  routineId: string;
  routineVersionId: string;
  title: string;
  startedAt: string;
  endedAt: string | null;
  updatedAt: string;
  lastResumedAt: string | null;
  pausedAt: string | null;
  activeDurationSeconds: number;
  pausedSeconds: number;
  restSeconds: number;
  effortScore: number | null;
  studentNote: string;
  status: LocalSessionStatus;
  resultStatus: SessionResultStatus | null;
  interrupted: boolean;
  sets: TrainingSessionSet[];
};

export type TrainingSessionPayload = {
  routineId: string;
  routineVersionId: string;
  title: string;
  startedAt: string;
  endedAt: string;
  durationSeconds: number;
  pausedSeconds: number;
  restSeconds: number;
  effortScore: number | null;
  studentNote: string;
  status: SessionResultStatus;
  sets: TrainingSessionSet[];
};

export type TrainingSessionOutboxEntry = {
  userId: string;
  sessionId: string;
  idempotencyKey: string;
  payload: TrainingSessionPayload;
  status: 'pending' | 'conflict';
  attempts: number;
  serverPayloadHash: string | null;
  serverSnapshot: TrainingSessionPayload | null;
  createdAt: string;
};

export type ServerSessionResult = {
  sync_status: 'synced' | 'already_synced' | 'resolved' | 'conflict';
  session_id: string;
  server_payload_hash: string;
  accepted_at: string;
  server_snapshot: TrainingSessionPayload;
};

export interface TrainingSessionStorage {
  saveDraft(userId: string, draft: TrainingSessionDraft): Promise<void>;
  getDraft(userId: string, sessionId: string): Promise<TrainingSessionDraft | null>;
  loadRecoverable(userId: string): Promise<{ draft: TrainingSessionDraft; wasInterrupted: boolean } | null>;
  enqueue(userId: string, draft: TrainingSessionDraft, payload: TrainingSessionPayload): Promise<{ alreadyQueued: boolean }>;
  getOutbox(userId: string, sessionId: string): Promise<TrainingSessionOutboxEntry | null>;
  listOutbox(userId: string): Promise<TrainingSessionOutboxEntry[]>;
  recordAttempt(userId: string, sessionId: string): Promise<void>;
  recordFailure(userId: string, sessionId: string): Promise<void>;
  markConflict(userId: string, sessionId: string, result: ServerSessionResult): Promise<void>;
  acknowledge(userId: string, sessionId: string, result: ServerSessionResult): Promise<void>;
  applyServerSnapshot(userId: string, sessionId: string, payload: TrainingSessionPayload): Promise<void>;
  clearAccount(userId: string): Promise<void>;
}

export async function loadTrainingSessionForResume(storage: TrainingSessionStorage, userId: string) {
  const recovered = await storage.loadRecoverable(userId);
  const pendingSessions = await storage.listOutbox(userId);
  const conflict = pendingSessions.find((entry) => entry.status === 'conflict') ?? null;
  const fallback = conflict ?? pendingSessions[0] ?? null;
  const draft = recovered?.draft
    ?? (fallback ? await storage.getDraft(userId, fallback.sessionId) : null);

  return {
    draft,
    wasInterrupted: recovered?.wasInterrupted ?? false,
    pendingSessions,
    conflictSessionId: conflict?.sessionId ?? null,
  };
}

export function createTrainingId() {
  const cryptoApi = globalThis.crypto;
  if (typeof cryptoApi?.randomUUID === 'function') return cryptoApi.randomUUID();
  const bytes = new Uint8Array(16);
  if (typeof cryptoApi?.getRandomValues === 'function') cryptoApi.getRandomValues(bytes);
  else bytes.forEach((_, index) => { bytes[index] = Math.floor(Math.random() * 256); });
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const uuid = createTrainingId;

function timestamp(value: Date | string) {
  const date = typeof value === 'string' ? new Date(value) : value;
  if (!Number.isFinite(date.getTime())) throw new Error('Horário da sessão inválido.');
  return date.toISOString();
}

function elapsedSeconds(from: string | null, to: string) {
  if (!from) return 0;
  const delta = (Date.parse(to) - Date.parse(from)) / 1000;
  return Number.isFinite(delta) ? Math.max(0, Math.floor(delta)) : 0;
}

export function createTrainingSessionDraft(userId: string, routine: StudentTrainingRoutine, at: Date | string = new Date()): TrainingSessionDraft {
  if (!userId || !routine.routineId || !routine.versionId) throw new Error('Aluno e versão de treino são necessários para iniciar.');
  const startedAt = timestamp(at);
  const sets = routine.items.flatMap((item) => Array.from({ length: item.sets }, (_, index): TrainingSessionSet => ({
    setId: uuid(),
    routineItemId: item.id,
    position: item.position,
    setNumber: index + 1,
    exerciseName: item.exerciseName,
    prescribedReps: item.reps,
    prescribedLoad: item.load,
    prescribedRestSeconds: item.restSeconds,
    actualReps: '',
    actualLoad: '',
    actualRestSeconds: 0,
    completed: false,
    observation: item.observation ?? '',
    mediaProvider: item.mediaProvider,
    mediaUrl: item.mediaUrl,
    mediaVideoId: item.mediaVideoId,
    demonstrationKind: item.demonstrationKind,
  })));
  if (!sets.length) throw new Error('A versão publicada não contém séries para executar.');
  return {
    userId,
    sessionId: uuid(),
    idempotencyKey: uuid(),
    routineId: routine.routineId,
    routineVersionId: routine.versionId,
    title: routine.title,
    startedAt,
    endedAt: null,
    updatedAt: startedAt,
    lastResumedAt: startedAt,
    pausedAt: null,
    activeDurationSeconds: 0,
    pausedSeconds: 0,
    restSeconds: 0,
    effortScore: null,
    studentNote: '',
    status: 'active',
    resultStatus: null,
    interrupted: false,
    sets,
  };
}

export function updateTrainingSessionSet(
  draft: TrainingSessionDraft,
  setId: string,
  patch: Partial<Pick<TrainingSessionSet, 'actualReps' | 'actualLoad' | 'actualRestSeconds' | 'completed'>>,
  at: Date | string = new Date(),
) {
  if (draft.status !== 'active' && draft.status !== 'paused') throw new Error('A sessão já foi enviada e não pode ser alterada.');
  if (!draft.sets.some((set) => set.setId === setId)) throw new Error('Série não encontrada nesta sessão.');
  return {
    ...draft,
    updatedAt: timestamp(at),
    sets: draft.sets.map((set) => set.setId === setId ? { ...set, ...patch } : set),
  };
}

export function updateTrainingSessionFeedback(
  draft: TrainingSessionDraft,
  feedback: { effortScore?: number | null; studentNote?: string },
  at: Date | string = new Date(),
) {
  if (draft.status !== 'active' && draft.status !== 'paused') throw new Error('A sessão já foi enviada e não pode ser alterada.');
  if (feedback.effortScore !== undefined && feedback.effortScore !== null && (!Number.isInteger(feedback.effortScore) || feedback.effortScore < 1 || feedback.effortScore > 8)) {
    throw new Error('O esforço precisa ficar entre 1 e 8.');
  }
  if (feedback.studentNote !== undefined && feedback.studentNote.length > 2000) throw new Error('O comentário ultrapassa 2.000 caracteres.');
  return { ...draft, ...feedback, updatedAt: timestamp(at) };
}

export function addTrainingSessionRest(draft: TrainingSessionDraft, setId: string, seconds: number, at: Date | string = new Date()) {
  if (!Number.isInteger(seconds) || seconds < 0 || seconds > 86400) throw new Error('Duração de descanso inválida.');
  const target = draft.sets.find((set) => set.setId === setId);
  if (!target) throw new Error('Série não encontrada nesta sessão.');
  const updated = updateTrainingSessionSet(draft, setId, {
    actualRestSeconds: target.actualRestSeconds + seconds,
  }, at);
  return { ...updated, restSeconds: draft.restSeconds + seconds };
}

export function checkpointTrainingSession(draft: TrainingSessionDraft, at: Date | string = new Date()) {
  const checkpointAt = timestamp(at);
  if (draft.status !== 'active') return { ...draft, updatedAt: checkpointAt };
  return {
    ...draft,
    activeDurationSeconds: draft.activeDurationSeconds + elapsedSeconds(draft.lastResumedAt, checkpointAt),
    lastResumedAt: checkpointAt,
    updatedAt: checkpointAt,
  };
}

export function pauseTrainingSession(draft: TrainingSessionDraft, at: Date | string = new Date()) {
  const pausedAt = timestamp(at);
  if (draft.status !== 'active') return draft;
  const checkpointed = checkpointTrainingSession(draft, pausedAt);
  return { ...checkpointed, status: 'paused' as const, pausedAt, lastResumedAt: null };
}

export function recoverTrainingSessionDraft(
  draft: TrainingSessionDraft,
  at: Date | string = new Date(),
): { draft: TrainingSessionDraft; wasInterrupted: boolean } {
  if (draft.status !== 'active') return { draft, wasInterrupted: false };
  const pausedAt = timestamp(at);
  return {
    draft: { ...draft, status: 'paused' as const, pausedAt, lastResumedAt: null, updatedAt: pausedAt, interrupted: true },
    wasInterrupted: true,
  };
}

export function resumeTrainingSession(draft: TrainingSessionDraft, at: Date | string = new Date()) {
  const resumedAt = timestamp(at);
  if (draft.status !== 'paused') return draft;
  return {
    ...draft,
    status: 'active' as const,
    pausedSeconds: draft.pausedSeconds + elapsedSeconds(draft.pausedAt, resumedAt),
    pausedAt: null,
    lastResumedAt: resumedAt,
    updatedAt: resumedAt,
    interrupted: false,
  };
}

export function finishTrainingSession(draft: TrainingSessionDraft, partial: boolean, at: Date | string = new Date()) {
  if (draft.status !== 'active' && draft.status !== 'paused') throw new Error('A sessão já foi finalizada.');
  if (!partial && draft.sets.some((set) => !set.completed)) throw new Error('Marque o encerramento como parcial enquanto houver séries pendentes.');
  const endedAt = timestamp(at);
  const running = draft.status === 'active' ? checkpointTrainingSession(draft, endedAt) : draft;
  const pauseAtFinish = elapsedSeconds(running.pausedAt, endedAt);
  return {
    ...running,
    status: 'queued' as const,
    resultStatus: partial ? 'partial' as const : 'completed' as const,
    endedAt,
    pausedSeconds: running.pausedSeconds + pauseAtFinish,
    lastResumedAt: null,
    pausedAt: null,
    updatedAt: endedAt,
  };
}

export function toTrainingSessionPayload(draft: TrainingSessionDraft): TrainingSessionPayload {
  if (draft.status !== 'queued' && draft.status !== 'synced') throw new Error('Finalize a sessão antes de sincronizar.');
  if (!draft.endedAt || !draft.resultStatus) throw new Error('A sessão não tem um encerramento válido.');
  if (draft.effortScore !== null && (!Number.isInteger(draft.effortScore) || draft.effortScore < 1 || draft.effortScore > 8)) throw new Error('O esforço precisa ficar entre 1 e 8.');
  if (draft.studentNote.length > 2000) throw new Error('O comentário ultrapassa 2.000 caracteres.');
  if (!draft.sets.length || draft.sets.length > 900) throw new Error('A sessão precisa conter até 900 séries.');
  if (draft.resultStatus === 'completed' && draft.sets.some((set) => !set.completed)) throw new Error('A conclusão total contém séries pendentes.');
  return {
    routineId: draft.routineId,
    routineVersionId: draft.routineVersionId,
    title: draft.title,
    startedAt: draft.startedAt,
    endedAt: draft.endedAt,
    durationSeconds: draft.activeDurationSeconds,
    pausedSeconds: draft.pausedSeconds,
    restSeconds: draft.restSeconds,
    effortScore: draft.effortScore,
    studentNote: draft.studentNote,
    status: draft.resultStatus,
    sets: draft.sets.map((set) => ({ ...set })),
  };
}

function parseRpcResult(data: unknown): ServerSessionResult {
  const row = Array.isArray(data) ? data[0] : data;
  if (!row || typeof row !== 'object') throw new Error('O servidor não confirmou a sessão.');
  const result = row as Record<string, unknown>;
  if (!['synced', 'already_synced', 'resolved', 'conflict'].includes(String(result.sync_status))) throw new Error('Estado de sincronização desconhecido.');
  if (typeof result.session_id !== 'string' || typeof result.server_payload_hash !== 'string') throw new Error('O servidor retornou uma confirmação incompleta.');
  return {
    sync_status: result.sync_status as ServerSessionResult['sync_status'],
    session_id: result.session_id,
    server_payload_hash: result.server_payload_hash,
    accepted_at: typeof result.accepted_at === 'string' ? result.accepted_at : new Date().toISOString(),
    server_snapshot: result.server_snapshot as TrainingSessionPayload,
  };
}

async function sendToServer(client: SupabaseClient, entry: TrainingSessionOutboxEntry, expectedServerHash: string | null = null) {
  const { data, error } = await client.rpc('sync_training_session', {
    client_session_id: entry.sessionId,
    client_idempotency_key: entry.idempotencyKey,
    session_payload: entry.payload,
    expected_server_hash: expectedServerHash,
  });
  if (error) throw error;
  return parseRpcResult(data);
}

const activeSyncs = new Map<string, Promise<{ attempted: number; synced: number; conflicts: number; failed: number }>>();

export function syncPendingTrainingSessions(storage: TrainingSessionStorage, client: SupabaseClient, userId: string) {
  const existing = activeSyncs.get(userId);
  if (existing) return existing;
  const pending = syncQueue(storage, client, userId).finally(() => { activeSyncs.delete(userId); });
  activeSyncs.set(userId, pending);
  return pending;
}

async function syncQueue(
  storage: TrainingSessionStorage,
  client: SupabaseClient,
  userId: string,
) {
  const summary = { attempted: 0, synced: 0, conflicts: 0, failed: 0 };
  const entries = await storage.listOutbox(userId);
  for (const entry of entries) {
    if (entry.status === 'conflict') break;
    summary.attempted += 1;
    await storage.recordAttempt(userId, entry.sessionId);
    try {
      const result = await sendToServer(client, entry);
      if (result.sync_status === 'conflict') {
        await storage.markConflict(userId, entry.sessionId, result);
        summary.conflicts += 1;
      } else {
        await storage.acknowledge(userId, entry.sessionId, result);
        summary.synced += 1;
      }
    } catch {
      await storage.recordFailure(userId, entry.sessionId);
      summary.failed += 1;
      break;
    }
  }
  return summary;
}

export async function resolveTrainingSessionConflict(
  storage: TrainingSessionStorage,
  client: SupabaseClient,
  userId: string,
  sessionId: string,
  choice: SessionConflictChoice,
) {
  const entry = await storage.getOutbox(userId, sessionId);
  if (!entry || entry.status !== 'conflict') throw new Error('Não há conflito pendente para esta sessão.');
  if (choice === 'keep_server') {
    if (!entry.serverSnapshot) throw new Error('A versão do servidor não está disponível para esta sessão.');
    await storage.applyServerSnapshot(userId, sessionId, entry.serverSnapshot);
    return 'kept_server' as const;
  }
  if (!entry.serverPayloadHash) throw new Error('O servidor não retornou uma versão para comparar.');
  await storage.recordAttempt(userId, sessionId);
  try {
    const result = await sendToServer(client, entry, entry.serverPayloadHash);
    if (result.sync_status === 'conflict') {
      await storage.markConflict(userId, sessionId, result);
      return 'conflict' as const;
    }
    await storage.acknowledge(userId, sessionId, result);
    return 'kept_local' as const;
  } catch {
    await storage.recordFailure(userId, sessionId);
    throw new Error('Não foi possível resolver o conflito. A cópia local continua guardada.');
  }
}
