import { Platform } from 'react-native';
import type { SQLiteDatabase } from 'expo-sqlite';

import {
  recoverTrainingSessionDraft,
  type TrainingSessionDraft,
  type TrainingSessionOutboxEntry,
  type TrainingSessionPayload,
  type TrainingSessionStorage,
  type ServerSessionResult,
} from './training-session-offline';

type StoredDraftRow = { status: TrainingSessionDraft['status']; payload_json: string };
type StoredOutboxRow = {
  user_id: string;
  session_id: string;
  idempotency_key: string;
  payload_json: string;
  status: TrainingSessionOutboxEntry['status'];
  attempts: number;
  server_payload_hash: string | null;
  server_snapshot_json: string | null;
  created_at: string;
};

export type SQLiteStorePlatform = 'native' | 'web';

const latestSchemaVersion = 1;
const writeQueues = new WeakMap<object, Promise<void>>();

function json<T>(source: string): T {
  try {
    return JSON.parse(source) as T;
  } catch {
    throw new Error('A sessão local não pôde ser lida.');
  }
}

async function withWriteLock<T>(db: SQLiteDatabase, work: () => Promise<T>): Promise<T> {
  const key = db as object;
  const previous = writeQueues.get(key) ?? Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  writeQueues.set(key, previous.then(() => gate));
  await previous;
  try {
    return await work();
  } finally {
    release();
  }
}

async function withTransaction<T>(db: SQLiteDatabase, platform: SQLiteStorePlatform, work: (tx: SQLiteDatabase) => Promise<T>) {
  return withWriteLock(db, async () => {
    let result!: T;
    if (platform === 'web') {
      await db.withTransactionAsync(async () => { result = await work(db); });
    } else {
      await db.withExclusiveTransactionAsync(async (tx) => { result = await work(tx); });
    }
    return result;
  });
}

async function migrate(db: SQLiteDatabase, platform: SQLiteStorePlatform) {
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  const versionRow = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  if ((versionRow?.user_version ?? 0) >= latestSchemaVersion) return;

  await withTransaction(db, platform, async (tx) => {
    await tx.execAsync(`
      CREATE TABLE IF NOT EXISTS training_session_drafts (
        user_id TEXT NOT NULL,
        session_id TEXT NOT NULL,
        idempotency_key TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('active', 'paused', 'queued', 'synced')),
        payload_json TEXT NOT NULL,
        server_payload_hash TEXT,
        synced_at TEXT,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (user_id, session_id),
        UNIQUE (user_id, idempotency_key)
      );
      CREATE INDEX IF NOT EXISTS training_session_drafts_account_state_idx
        ON training_session_drafts (user_id, status, updated_at DESC);
      CREATE TABLE IF NOT EXISTS training_session_outbox (
        user_id TEXT NOT NULL,
        session_id TEXT NOT NULL,
        idempotency_key TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('pending', 'conflict')),
        attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
        last_attempt_at TEXT,
        last_error TEXT,
        server_payload_hash TEXT,
        server_snapshot_json TEXT,
        created_at TEXT NOT NULL,
        PRIMARY KEY (user_id, session_id),
        UNIQUE (user_id, idempotency_key),
        FOREIGN KEY (user_id, session_id)
          REFERENCES training_session_drafts (user_id, session_id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS training_session_outbox_account_state_idx
        ON training_session_outbox (user_id, status, created_at);
      PRAGMA user_version = ${latestSchemaVersion};
    `);
  });
}

function outboxEntry(row: StoredOutboxRow): TrainingSessionOutboxEntry {
  return {
    userId: row.user_id,
    sessionId: row.session_id,
    idempotencyKey: row.idempotency_key,
    payload: json<TrainingSessionPayload>(row.payload_json),
    status: row.status,
    attempts: row.attempts,
    serverPayloadHash: row.server_payload_hash,
    serverSnapshot: row.server_snapshot_json ? json<TrainingSessionPayload>(row.server_snapshot_json) : null,
    createdAt: row.created_at,
  };
}

function fromServerSnapshot(
  userId: string,
  sessionId: string,
  idempotencyKey: string,
  payload: TrainingSessionPayload,
): TrainingSessionDraft {
  return {
    userId,
    sessionId,
    idempotencyKey,
    routineId: payload.routineId,
    routineVersionId: payload.routineVersionId,
    title: payload.title,
    startedAt: payload.startedAt,
    endedAt: payload.endedAt,
    updatedAt: payload.endedAt,
    lastResumedAt: null,
    pausedAt: null,
    activeDurationSeconds: payload.durationSeconds,
    pausedSeconds: payload.pausedSeconds,
    restSeconds: payload.restSeconds,
    effortScore: payload.effortScore,
    studentNote: payload.studentNote,
    status: 'synced',
    resultStatus: payload.status,
    interrupted: false,
    sets: payload.sets,
  };
}

async function upsertDraft(tx: SQLiteDatabase, userId: string, draft: TrainingSessionDraft, serverHash: string | null = null, syncedAt: string | null = null) {
  await tx.runAsync(
    `INSERT INTO training_session_drafts
       (user_id, session_id, idempotency_key, status, payload_json, server_payload_hash, synced_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, session_id) DO UPDATE SET
       idempotency_key = excluded.idempotency_key,
       status = excluded.status,
       payload_json = excluded.payload_json,
       server_payload_hash = excluded.server_payload_hash,
       synced_at = excluded.synced_at,
       updated_at = excluded.updated_at`,
    userId,
    draft.sessionId,
    draft.idempotencyKey,
    draft.status,
    JSON.stringify(draft),
    serverHash,
    syncedAt,
    draft.updatedAt,
  );
}

export function createSQLiteTrainingSessionStorage(db: SQLiteDatabase, platform: SQLiteStorePlatform = Platform.OS === 'web' ? 'web' : 'native'): TrainingSessionStorage {
  return {
    async saveDraft(userId, draft) {
      if (!userId || draft.userId !== userId || (draft.status !== 'active' && draft.status !== 'paused')) {
        throw new Error('Esta sessão não pode ser gravada nesta conta.');
      }
      await withTransaction(db, platform, async (tx) => {
        const existing = await tx.getFirstAsync<Pick<StoredDraftRow, 'status'>>(
          'SELECT status FROM training_session_drafts WHERE user_id = ? AND session_id = ?', userId, draft.sessionId,
        );
        if (existing && existing.status !== 'active' && existing.status !== 'paused') {
          throw new Error('A sessão já foi enviada e não pode ser alterada.');
        }
        await upsertDraft(tx, userId, draft);
      });
    },

    async getDraft(userId, sessionId) {
      const row = await db.getFirstAsync<Pick<StoredDraftRow, 'payload_json'>>(
        'SELECT payload_json FROM training_session_drafts WHERE user_id = ? AND session_id = ?', userId, sessionId,
      );
      return row ? json<TrainingSessionDraft>(row.payload_json) : null;
    },

    async loadRecoverable(userId) {
      const row = await db.getFirstAsync<StoredDraftRow>(
        `SELECT status, payload_json FROM training_session_drafts
         WHERE user_id = ? AND status IN ('active', 'paused')
         ORDER BY updated_at DESC LIMIT 1`, userId,
      );
      if (!row) return null;
      let draft = json<TrainingSessionDraft>(row.payload_json);
      const wasInterrupted = row.status === 'active';
      if (wasInterrupted) {
        draft = recoverTrainingSessionDraft(draft).draft;
        await this.saveDraft(userId, draft);
      }
      return { draft, wasInterrupted };
    },

    async enqueue(userId, draft, payload) {
      if (!userId || draft.userId !== userId || draft.status !== 'queued' || draft.endedAt === null) {
        throw new Error('Finalize a sessão antes de colocá-la na fila.');
      }
      return withTransaction(db, platform, async (tx) => {
        const existing = await tx.getFirstAsync<StoredOutboxRow>(
          `SELECT * FROM training_session_outbox
           WHERE user_id = ? AND (session_id = ? OR idempotency_key = ?) LIMIT 1`,
          userId, draft.sessionId, draft.idempotencyKey,
        );
        if (existing) {
          const sameAttempt = existing.session_id === draft.sessionId
            && existing.idempotency_key === draft.idempotencyKey
            && JSON.stringify(json<TrainingSessionPayload>(existing.payload_json)) === JSON.stringify(payload);
          if (!sameAttempt) throw new Error('Esta chave já está ligada a outra sessão.');
          return { alreadyQueued: true };
        }
        await upsertDraft(tx, userId, draft);
        await tx.runAsync(
          `INSERT INTO training_session_outbox
             (user_id, session_id, idempotency_key, payload_json, status, created_at)
           VALUES (?, ?, ?, ?, 'pending', ?)`,
          userId, draft.sessionId, draft.idempotencyKey, JSON.stringify(payload), new Date().toISOString(),
        );
        return { alreadyQueued: false };
      });
    },

    async getOutbox(userId, sessionId) {
      const row = await db.getFirstAsync<StoredOutboxRow>(
        'SELECT * FROM training_session_outbox WHERE user_id = ? AND session_id = ?', userId, sessionId,
      );
      return row ? outboxEntry(row) : null;
    },

    async listOutbox(userId) {
      const rows = await db.getAllAsync<StoredOutboxRow>(
        'SELECT * FROM training_session_outbox WHERE user_id = ? ORDER BY created_at, session_id', userId,
      );
      return rows.map(outboxEntry);
    },

    async recordAttempt(userId, sessionId) {
      await db.runAsync(
        `UPDATE training_session_outbox
         SET attempts = attempts + 1, last_attempt_at = ?, last_error = NULL
         WHERE user_id = ? AND session_id = ?`, new Date().toISOString(), userId, sessionId,
      );
    },

    async recordFailure(userId, sessionId) {
      await db.runAsync(
        `UPDATE training_session_outbox SET last_error = 'network_or_server_error'
         WHERE user_id = ? AND session_id = ?`, userId, sessionId,
      );
    },

    async markConflict(userId, sessionId, result: ServerSessionResult) {
      await db.runAsync(
        `UPDATE training_session_outbox
         SET status = 'conflict', server_payload_hash = ?, server_snapshot_json = ?, last_error = NULL
         WHERE user_id = ? AND session_id = ?`,
        result.server_payload_hash, JSON.stringify(result.server_snapshot), userId, sessionId,
      );
    },

    async acknowledge(userId, sessionId, result: ServerSessionResult) {
      await withTransaction(db, platform, async (tx) => {
        const row = await tx.getFirstAsync<Pick<StoredDraftRow, 'payload_json'>>(
          'SELECT payload_json FROM training_session_drafts WHERE user_id = ? AND session_id = ?', userId, sessionId,
        );
        if (row) {
          const draft = { ...json<TrainingSessionDraft>(row.payload_json), status: 'synced' as const, updatedAt: result.accepted_at };
          await upsertDraft(tx, userId, draft, result.server_payload_hash, result.accepted_at);
        }
        await tx.runAsync('DELETE FROM training_session_outbox WHERE user_id = ? AND session_id = ?', userId, sessionId);
      });
    },

    async applyServerSnapshot(userId, sessionId, payload) {
      await withTransaction(db, platform, async (tx) => {
        const outbox = await tx.getFirstAsync<Pick<StoredOutboxRow, 'idempotency_key' | 'server_payload_hash'>>(
          'SELECT idempotency_key, server_payload_hash FROM training_session_outbox WHERE user_id = ? AND session_id = ?', userId, sessionId,
        );
        if (!outbox) throw new Error('A cópia local do conflito não está mais disponível.');
        const draft = fromServerSnapshot(userId, sessionId, outbox.idempotency_key, payload);
        await upsertDraft(tx, userId, draft, outbox.server_payload_hash, new Date().toISOString());
        await tx.runAsync('DELETE FROM training_session_outbox WHERE user_id = ? AND session_id = ?', userId, sessionId);
      });
    },

    async clearAccount(userId) {
      if (!userId) return;
      await withTransaction(db, platform, async (tx) => {
        await tx.runAsync('DELETE FROM training_session_outbox WHERE user_id = ?', userId);
        await tx.runAsync('DELETE FROM training_session_drafts WHERE user_id = ?', userId);
      });
    },
  };
}

export async function openTrainingSessionStorage(): Promise<TrainingSessionStorage> {
  const sqlite = await import('expo-sqlite');
  const db = await sqlite.openDatabaseAsync('samera-training-sessions.db');
  const platform: SQLiteStorePlatform = Platform.OS === 'web' ? 'web' : 'native';
  await migrate(db, platform);
  return createSQLiteTrainingSessionStorage(db, platform);
}

export async function clearTrainingDataForAccount(userId: string) {
  const storage = await openTrainingSessionStorage();
  await storage.clearAccount(userId);
}
