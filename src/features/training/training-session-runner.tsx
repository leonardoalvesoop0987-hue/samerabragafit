import { useEffect, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { SupabaseClient } from '@supabase/supabase-js';

import { colors, radius, spacing } from '@/constants/theme';
import { ExerciseDemonstration } from './exercise-demonstration';
import type { StudentTrainingRoutine } from './training-service';
import {
  addTrainingSessionRest,
  createTrainingSessionDraft,
  finishTrainingSession,
  loadTrainingSessionForResume,
  pauseTrainingSession,
  resumeTrainingSession,
  resolveTrainingSessionConflict,
  syncPendingTrainingSessions,
  toTrainingSessionPayload,
  updateTrainingSessionFeedback,
  updateTrainingSessionSet,
  type TrainingSessionDraft,
  type TrainingSessionStorage,
} from './training-session-offline';
import { openTrainingSessionStorage } from './training-session-sqlite';

async function registerStart(client: SupabaseClient, draft: TrainingSessionDraft) {
  const { error } = await client.rpc('start_training_session', { client_session_id: draft.sessionId,
    target_routine: draft.routineId, target_version: draft.routineVersionId, started_at: draft.startedAt });
  if (error) throw error;
}

export function TrainingSessionRunner({ userId, routine, client, offline }: {
  userId: string;
  routine: StudentTrainingRoutine | null;
  client: SupabaseClient | null;
  offline: boolean;
}) {
  const [storage, setStorage] = useState<TrainingSessionStorage | null>(null);
  const [draft, setDraft] = useState<TrainingSessionDraft | null>(null);
  const [pendingCount, setPendingCount] = useState(0);
  const [conflictSessionId, setConflictSessionId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [previewSetId, setPreviewSetId] = useState('');
  const [finishReview, setFinishReview] = useState<'completed' | 'partial' | null>(null);
  const draftRef = useRef<TrainingSessionDraft | null>(null);
  const finishingRef = useRef(false);
  const startingRef = useRef(false);

  function setCurrent(next: TrainingSessionDraft | null) {
    draftRef.current = next;
    setDraft(next);
  }

  const draftSessionId = draft?.sessionId;
  const draftStatus = draft?.status;

  useEffect(() => {
    let active = true;
    void openTrainingSessionStorage().then(async (opened) => {
      const restored = await loadTrainingSessionForResume(opened, userId);
      if (!active) return;
      setStorage(opened);
      setCurrent(restored.draft);
      setPendingCount(restored.pendingSessions.length);
      setConflictSessionId(restored.conflictSessionId);
      if (restored.wasInterrupted) setNotice('O app fechou durante este treino. Seu progresso foi recuperado e pausado.');
    }).catch(() => {
      if (active) setError('Não foi possível abrir o armazenamento local do treino.');
    });
    return () => { active = false; };
  }, [userId]);

  useEffect(() => {
    if (!draftSessionId || draftStatus !== 'active' || !storage) return;
    const interval = setInterval(() => {
      const current = draftRef.current;
      if (finishingRef.current || !current || current.status !== 'active') return;
      const checkpoint = { ...current, activeDurationSeconds: current.activeDurationSeconds + 1, lastResumedAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
      setCurrent(checkpoint);
      void storage.saveDraft(userId, checkpoint).catch(() => setError('O progresso ainda está na memória. Tente novamente para gravá-lo no aparelho.'));
    }, 1000);
    return () => clearInterval(interval);
  }, [draftSessionId, draftStatus, storage, userId]);

  useEffect(() => {
    if (!storage) return;
    const subscription = AppState.addEventListener('change', (state) => {
      const current = draftRef.current;
      if (state !== 'active' && current?.status === 'active') {
        const paused = pauseTrainingSession(current);
        setCurrent(paused);
        void storage.saveDraft(userId, paused).catch(() => setError('O treino foi pausado, mas a última gravação falhou.'));
      }
    });
    return () => subscription.remove();
  }, [storage, userId]);

  async function persist(next: TrainingSessionDraft) {
    if (!storage) throw new Error('O armazenamento local ainda está abrindo.');
    setCurrent(next);
    await storage.saveDraft(userId, next);
  }

  async function start() {
    if (!storage || !routine || startingRef.current) return;
    startingRef.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const next = createTrainingSessionDraft(userId, routine);
      await storage.saveDraft(userId, next);
      setCurrent(next);
      if (client && !offline) {
        try { await registerStart(client, next); }
        catch (e) {
          if (e && typeof e === 'object' && 'code' in e && ['40001','42501','22023'].includes(String(e.code))) {
            const paused = pauseTrainingSession(next);
            setCurrent(paused);
            await storage.saveDraft(userId, paused);
            setError('O servidor recusou o início. Atualize os treinos ou peça à consultoria para revisar a sessão em andamento.');
          } else {
            setNotice('Treino salvo neste aparelho. O início será reenviado com a mesma sessão quando a conexão voltar.');
          }
        }
      }
    } catch (startError) {
      setError(startError instanceof Error ? startError.message : 'Não foi possível iniciar o treino.');
    } finally {
      startingRef.current = false;
      setBusy(false);
    }
  }

  useEffect(() => {
    const current = draftRef.current;
    if (!client || offline || !current || !['active','paused'].includes(current.status)) return;
    let active = true;
    void registerStart(client, current).catch((e: unknown) => {
      if (!active) return;
      if (e && typeof e === 'object' && 'code' in e && ['40001','42501','22023'].includes(String(e.code))) {
        setError('O servidor recusou o início. Peça à consultoria para revisar a sessão em andamento.');
      } else setNotice('O início permanece salvo neste aparelho até a conexão voltar.');
    });
    return () => { active = false; };
  }, [client, offline, draft?.sessionId, draft?.status]);

  useEffect(() => {
    if (!storage || !client || offline) return;
    let active = true;
    const send = async () => {
      try {
        const queue = await storage.listOutbox(userId);
        if (!queue.length || !active) return;
        setNotice('Enviando sessões salvas…');
        const result = await syncPendingTrainingSessions(storage, client, userId);
        const remaining = await storage.listOutbox(userId);
        if (!active) return;
        setPendingCount(remaining.length);
        setConflictSessionId(remaining.find(entry => entry.status === 'conflict')?.sessionId ?? null);
        const current = draftRef.current;
        if (current?.status === 'queued') setCurrent(await storage.getDraft(userId, current.sessionId));
        if (active) setNotice(result.conflicts ? 'Há uma divergência para revisar.' : result.failed ? 'A sessão continua na fila local.' : result.synced ? 'Treino e feedback enviados.' : 'Sessões aguardam revisão.');
      } catch { if (active) setNotice('A sessão continua na fila local.'); }
    };
    void send();
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') void send(); });
    if (typeof window !== 'undefined') window.addEventListener('online', send);
    return () => { active = false; subscription.remove(); if (typeof window !== 'undefined') window.removeEventListener('online', send); };
  }, [storage, client, offline, userId]);

  async function updateSet(setId: string, patch: Parameters<typeof updateTrainingSessionSet>[2]) {
    const current = draftRef.current;
    if (!current) return;
    try {
      await persist(updateTrainingSessionSet(current, setId, patch));
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : 'Não foi possível salvar a série.');
    }
  }

  async function updateFeedback(patch: Parameters<typeof updateTrainingSessionFeedback>[1]) {
    const current = draftRef.current;
    if (!current) return;
    try {
      await persist(updateTrainingSessionFeedback(current, patch));
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : 'Não foi possível salvar o feedback.');
    }
  }

  async function changePause() {
    const current = draftRef.current;
    if (!current) return;
    try {
      const next = current.status === 'active' ? pauseTrainingSession(current) : resumeTrainingSession(current);
      if (next !== current) await persist(next);
    } catch (pauseError) {
      setError(pauseError instanceof Error ? pauseError.message : 'Não foi possível alterar a pausa.');
    }
  }

  async function addRest(setId: string) {
    const current = draftRef.current;
    if (!current) return;
    try {
      await persist(addTrainingSessionRest(current, setId, 30));
    } catch (restError) {
      setError(restError instanceof Error ? restError.message : 'Não foi possível salvar o descanso.');
    }
  }

  async function finish(partial: boolean) {
    const current = draftRef.current;
    if (!current || !storage) return;
    finishingRef.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const finished = finishTrainingSession(current, partial);
      const payload = toTrainingSessionPayload(finished);
      await storage.enqueue(userId, finished, payload);
      setCurrent(finished);
      const queue = await storage.listOutbox(userId);
      setPendingCount(queue.length);
      setConflictSessionId(queue.find((entry) => entry.status === 'conflict')?.sessionId ?? null);
      setNotice('Treino salvo neste aparelho. A sincronização pode continuar quando a rede voltar.');
      if (client && !offline) await syncNow();
    } catch (finishError) {
      setError(finishError instanceof Error ? finishError.message : 'Não foi possível concluir o treino.');
    } finally {
      finishingRef.current = false;
      setBusy(false);
    }
  }

  async function syncNow() {
    if (offline) {
      setNotice('A sessão está guardada neste aparelho e será enviada quando a rede voltar.');
      return;
    }
    if (!storage || !client) {
      setNotice('A sessão está guardada no aparelho e será enviada quando houver conexão.');
      return;
    }
    setBusy(true);
    try {
      const result = await syncPendingTrainingSessions(storage, client, userId);
      const queue = await storage.listOutbox(userId);
      setPendingCount(queue.length);
      setConflictSessionId(queue.find((entry) => entry.status === 'conflict')?.sessionId ?? null);
      const current = draftRef.current;
      if (current) setCurrent(await storage.getDraft(userId, current.sessionId));
      setNotice(result.conflicts
        ? 'Há uma divergência para revisar. As duas cópias continuam guardadas.'
        : result.failed
          ? 'A sessão continua na fila local. Tente sincronizar novamente quando a rede estiver estável.'
          : result.synced
            ? 'Treino e feedback enviados para a Sâmera.'
            : 'Não há sessões aguardando envio.');
    } catch {
      setNotice('A sessão continua na fila local. Tente sincronizar novamente quando a rede estiver estável.');
    } finally {
      setBusy(false);
    }
  }

  async function reviewConflict() {
    if (!storage || !conflictSessionId) return;
    const saved = await storage.getDraft(userId, conflictSessionId);
    if (saved) setCurrent(saved);
    else setError('Não foi possível abrir a cópia local do conflito.');
  }

  async function resolveConflict(choice: 'keep_local' | 'keep_server') {
    if (!storage || !client || !conflictSessionId) return;
    setBusy(true);
    setError('');
    try {
      const result = await resolveTrainingSessionConflict(storage, client, userId, conflictSessionId, choice);
      const queue = await storage.listOutbox(userId);
      setPendingCount(queue.length);
      setConflictSessionId(queue.find((entry) => entry.status === 'conflict')?.sessionId ?? null);
      setCurrent(await storage.getDraft(userId, conflictSessionId));
      setNotice(result === 'conflict'
        ? 'O servidor mudou novamente. As duas cópias continuam guardadas para outra revisão.'
        : choice === 'keep_server'
          ? 'A versão do servidor foi mantida no aparelho.'
          : 'Sua versão foi salva no servidor após a confirmação do conflito.');
    } catch (resolveError) {
      setError(resolveError instanceof Error ? resolveError.message : 'Não foi possível resolver o conflito.');
    } finally {
      setBusy(false);
    }
  }

  if (!storage) return <View style={styles.card}><Text style={styles.body}>{error || 'Preparando o salvamento local…'}</Text></View>;

  if (!draft || draft.status === 'synced') {
    return (
      <View style={styles.card}>
        <Text style={styles.title}>{draft?.status === 'synced' ? 'Treino enviado' : 'Executar treino'}</Text>
        {!routine ? <Text style={styles.body}>Este aparelho não tem um treino publicado salvo para iniciar offline.</Text> : null}
        {draft?.status === 'synced' ? <Text style={styles.body}>Seu resultado e feedback foram sincronizados.</Text> : null}
        {pendingCount > 0 ? <Text style={styles.body}>{pendingCount} sessão(ões) aguardando rede ou revisão.</Text> : null}
        {routine ? <Pressable accessibilityRole="button" disabled={busy} onPress={() => void start()} style={styles.primary}>
          <Text style={styles.primaryText}>{busy ? 'Preparando…' : offline ? 'Iniciar treino offline' : 'Iniciar treino'}</Text>
        </Pressable> : null}
        {conflictSessionId ? <Pressable accessibilityRole="button" disabled={busy} onPress={() => void reviewConflict()} style={styles.secondary}><Text style={styles.secondaryText}>Revisar divergência</Text></Pressable> : null}
        {pendingCount > 0 ? <Pressable accessibilityRole="button" disabled={busy} onPress={() => void syncNow()} style={styles.secondary}><Text style={styles.secondaryText}>Sincronizar sessões</Text></Pressable> : null}
        {notice ? <Text accessibilityRole="status" style={styles.notice}>{notice}</Text> : null}
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      </View>
    );
  }

  if (draft.status === 'queued') {
    const hasConflict = conflictSessionId === draft.sessionId;
    return (
      <View style={styles.card}>
        <Text style={styles.title}>{hasConflict ? 'Revisar divergência' : 'Treino salvo offline'}</Text>
        <Text style={styles.body}>{hasConflict
          ? 'A sessão já existe no servidor com conteúdo diferente. Escolha qual versão deve ficar.'
          : 'O treino e o feedback estão guardados neste aparelho até a confirmação do servidor.'}</Text>
        {conflictSessionId && !hasConflict ? <Pressable accessibilityRole="button" disabled={busy} onPress={() => void reviewConflict()} style={styles.secondary}><Text style={styles.secondaryText}>Revisar divergência</Text></Pressable> : null}
        {!hasConflict && routine ? <Pressable accessibilityRole="button" disabled={busy} onPress={() => void start()} style={styles.secondary}><Text style={styles.secondaryText}>Iniciar outro treino</Text></Pressable> : null}
        {hasConflict ? <>
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => void resolveConflict('keep_server')} style={styles.secondary}><Text style={styles.secondaryText}>Manter versão do servidor</Text></Pressable>
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => void resolveConflict('keep_local')} style={styles.primary}><Text style={styles.primaryText}>Manter minha versão</Text></Pressable>
        </> : <Pressable accessibilityRole="button" disabled={busy} onPress={() => void syncNow()} style={styles.primary}><Text style={styles.primaryText}>{busy ? 'Enviando…' : 'Sincronizar sessão'}</Text></Pressable>}
        {notice ? <Text accessibilityRole="status" style={styles.notice}>{notice}</Text> : null}
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        {pendingCount > 0 ? <Text style={styles.bodySmall}>Fila local: {pendingCount} sessão(ões).</Text> : null}
      </View>
    );
  }

  return (
    <View style={styles.card}>
      <Text style={styles.title}>{draft.title}</Text>
      <Text style={styles.body}>{draft.status === 'paused' ? 'Treino pausado' : 'Progresso salvo a cada alteração'}</Text>
      {draft.interrupted ? <Text accessibilityRole="status" style={styles.notice}>Sessão retomada após o app fechar. O tempo fechado não entrou no tempo ativo.</Text> : null}
      <Pressable accessibilityRole="button" disabled={busy} onPress={() => void changePause()} style={styles.secondary}>
        <Text style={styles.secondaryText}>{draft.status === 'active' ? 'Pausar treino' : 'Continuar treino'}</Text>
      </Pressable>

      {draft.sets.map((set) => {
        const item = routine && set.setNumber === 1 && draft.routineVersionId === routine.versionId
          ? routine.items.find(({ id }) => id === set.routineItemId)
          : undefined;
        return (
          <View key={set.setId} style={styles.setCard}>
            <View style={styles.setHeader}>
              <Text style={styles.setTitle}>{set.position}. {set.exerciseName}, série {set.setNumber}</Text>
              <Text style={styles.bodySmall}>{set.prescribedReps}{set.prescribedLoad ? ` · ${set.prescribedLoad}` : ''}</Text>
            </View>
            {set.setNumber === 1 && set.observation ? <Text style={styles.body}>Observação para este aluno: {set.observation}</Text> : null}
            {set.setNumber === 1 ? (
              <ExerciseDemonstration
                name={set.exerciseName}
                provider={set.mediaProvider ?? item?.mediaProvider}
                url={set.mediaUrl ?? item?.mediaUrl}
                videoId={set.mediaVideoId ?? item?.mediaVideoId}
                showGif={(set.demonstrationKind ?? item?.demonstrationKind) !== 'none'}
                expanded={previewSetId === set.setId}
                onToggle={() => setPreviewSetId(previewSetId === set.setId ? '' : set.setId)}
              />
            ) : null}
            <View style={styles.fields}>
              <TextInput accessibilityLabel={`Repetições feitas: ${set.exerciseName}, série ${set.setNumber}`} keyboardType="numeric" onChangeText={(value) => void updateSet(set.setId, { actualReps: value.slice(0, 80) })} placeholder="Repetições feitas" placeholderTextColor={colors.muted} style={styles.input} value={set.actualReps} />
              <TextInput accessibilityLabel={`Carga usada: ${set.exerciseName}, série ${set.setNumber}`} onChangeText={(value) => void updateSet(set.setId, { actualLoad: value.slice(0, 80) })} placeholder="Carga usada" placeholderTextColor={colors.muted} style={styles.input} value={set.actualLoad} />
            </View>
            <View style={styles.setActions}>
              <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: set.completed }} onPress={() => void updateSet(set.setId, { completed: !set.completed })} style={[styles.check, set.completed && styles.checkDone]}>
                <Text style={[styles.checkText, set.completed && styles.checkTextDone]}>{set.completed ? 'Série concluída' : 'Marcar série concluída'}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => void addRest(set.setId)} style={styles.restButton}><Text style={styles.secondaryText}>+30 s descanso</Text></Pressable>
            </View>
          </View>
        );
      })}

      <Text style={styles.fieldLabel}>Esforço percebido (1 a 8)</Text>
      <TextInput accessibilityLabel="Esforço percebido de 1 a 8" keyboardType="numeric" maxLength={1} onChangeText={(value) => {
        const effort = value === '' ? null : Number(value);
        if (value === '' || (Number.isInteger(effort) && effort! >= 1 && effort! <= 8)) void updateFeedback({ effortScore: effort });
      }} placeholder="1 a 8" placeholderTextColor={colors.muted} style={styles.input} value={draft.effortScore?.toString() ?? ''} />
      <Text style={styles.fieldLabel}>Comentário para a personal</Text>
      <TextInput accessibilityLabel="Comentário para a personal" multiline onChangeText={(studentNote) => void updateFeedback({ studentNote: studentNote.slice(0, 2000) })} placeholder="Como você se sentiu neste treino?" placeholderTextColor={colors.muted} style={[styles.input, styles.noteInput]} value={draft.studentNote} />

      {finishReview ? <>
        <Text style={styles.title}>Resumo do treino</Text>
        <Text style={styles.body}>{draft.title} · {draft.sets.filter((s) => s.completed).length} de {draft.sets.length} séries</Text>
        <Text style={styles.body}>{finishReview === 'partial' ? 'Finalização parcial' : 'Treino concluído'}</Text>
        <Pressable accessibilityRole="button" disabled={busy} onPress={() => void finish(finishReview === 'partial')} style={styles.primary}>
          <Text style={styles.primaryText}>{busy ? 'Salvando…' : 'Confirmar finalização'}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => setFinishReview(null)} style={styles.secondary}><Text style={styles.secondaryText}>Voltar ao treino</Text></Pressable>
      </> : <>
        <Pressable accessibilityRole="button" disabled={busy} onPress={() => setFinishReview(draft.sets.every(s => s.completed) ? 'completed' : 'partial')} style={styles.primary}>
          <Text style={styles.primaryText}>Finalizar treino</Text>
        </Pressable>
      </>}
      {pendingCount > 0 ? <Pressable accessibilityRole="button" disabled={busy} onPress={() => void syncNow()} style={styles.secondary}><Text style={styles.secondaryText}>Sincronizar sessões anteriores</Text></Pressable> : null}
      {notice ? <Text accessibilityRole="status" style={styles.notice}>{notice}</Text> : null}
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      {pendingCount > 0 ? <Text style={styles.bodySmall}>Fila local: {pendingCount} sessão(ões).</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderColor: colors.line, borderWidth: 1, borderRadius: radius.md, padding: spacing.md, gap: spacing.md },
  title: { color: colors.ink, fontSize: 18, fontWeight: '700' },
  body: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  bodySmall: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  setCard: { borderTopColor: colors.line, borderTopWidth: 1, paddingTop: spacing.sm, gap: spacing.sm },
  setHeader: { gap: 3 },
  setTitle: { color: colors.ink, fontSize: 14, fontWeight: '700' },
  fields: { flexDirection: 'row', gap: spacing.sm },
  input: { flex: 1, minHeight: 44, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, paddingHorizontal: spacing.sm, color: colors.ink, fontSize: 14 },
  noteInput: { minHeight: 84, paddingTop: spacing.sm, textAlignVertical: 'top' },
  setActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  check: { minHeight: 40, justifyContent: 'center', paddingHorizontal: spacing.sm, borderWidth: 1, borderColor: colors.line, borderRadius: radius.sm },
  checkDone: { backgroundColor: '#E8F3EB', borderColor: colors.success },
  checkText: { color: colors.ink, fontSize: 12, fontWeight: '600' },
  checkTextDone: { color: colors.success },
  restButton: { minHeight: 40, justifyContent: 'center', paddingHorizontal: spacing.sm, backgroundColor: '#F1E9FA', borderRadius: radius.sm },
  fieldLabel: { color: colors.ink, fontSize: 13, fontWeight: '600', marginBottom: -spacing.xs },
  primary: { minHeight: 46, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.purple, borderRadius: radius.sm, paddingHorizontal: spacing.md },
  primaryText: { color: colors.surface, fontSize: 14, fontWeight: '700' },
  secondary: { minHeight: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F1E9FA', borderRadius: radius.sm, paddingHorizontal: spacing.md },
  secondaryText: { color: colors.purpleDark, fontSize: 13, fontWeight: '700' },
  disabled: { opacity: 0.5 },
  notice: { color: colors.success, fontSize: 13, lineHeight: 19 },
  error: { color: colors.danger, fontSize: 13, lineHeight: 19 },
});
