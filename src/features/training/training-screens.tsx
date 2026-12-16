import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams, useFocusEffect, usePreventRemove } from 'expo-router';

import { colors, radius, spacing } from '@/constants/theme';
import { useAuth } from '@/features/auth/auth-context';
import { getCoachWorkspaceId } from '@/features/coach/student-service';
import { getSupabaseClient } from '@/lib/supabase';
import {
  addCatalogExercise,
  bindCatalogRecommendation,
  addTrainingExerciseMedia,
  approveTrainingExerciseMedia,
  createTrainingExercise,
  getMyTrainingPlan,
  listActiveStudents,
  listTrainingExercises,
  parseMediaSource,
  parseYouTubeShort,
  prepareTrainingShort,
  prepareRecommendedTrainingMedia,
  publishTrainingRoutineV2,
  saveTrainingDraft,
  listCoachTrainingRoutines,
  trainingAction,
  type StudentTrainingItem,
  type StudentTrainingRoutine,
  type TrainingExercise,
  type TrainingExerciseMedia,
  type CatalogRecommendation,
} from './training-service';
import { ExerciseCatalogBrowser } from './exercise-catalog-browser';
import { ExerciseDemonstration } from './exercise-demonstration';
import { findExerciseGif, normalizeExerciseName, type CatalogExercise } from './exercise-gif-catalog';
import { TrainingSessionRunner } from './training-session-runner';
import { StudentTrainingHistory } from './training-history';
import { createTrainingId } from './training-session-offline';
import { WEEKDAYS, trainingDayLabels, routinesForToday } from './training-schedule';
import { Alert, AppState, Platform } from 'react-native';

function errorMessage(error: unknown) {
  if (error instanceof Error) return error.message;
  return 'Não foi possível concluir esta ação. Tente novamente.';
}

function PageTitle({ eyebrow, title, subtitle }: { eyebrow: string; title: string; subtitle: string }) {
  return (
    <View style={styles.heading}>
      <Text style={styles.eyebrow}>{eyebrow}</Text>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.subtitle}>{subtitle}</Text>
    </View>
  );
}

function PrimaryButton({ label, onPress, disabled = false }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={[styles.primaryButton, disabled && styles.disabledButton]}>
      <Text style={styles.primaryButtonText}>{label}</Text>
    </Pressable>
  );
}

function Field({ label, value, onChangeText, placeholder, editable = true, multiline = false, keyboardType = 'default' }: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  editable?: boolean;
  multiline?: boolean;
  keyboardType?: 'default' | 'numeric' | 'decimal-pad' | 'url';
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        autoCapitalize={keyboardType === 'url' ? 'none' : undefined}
        autoCorrect={keyboardType === 'url' ? false : undefined}
        editable={editable}
        keyboardType={keyboardType}
        multiline={multiline}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        style={[styles.input, multiline && styles.multilineInput]}
        value={value}
      />
    </View>
  );
}

export function TrainingLibraryScreen() {
  const { session } = useAuth();
  const [workspaceId, setWorkspaceId] = useState('');
  const [exercises, setExercises] = useState<TrainingExercise[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [name, setName] = useState('');
  const [instructions, setInstructions] = useState('');
  const [mediaUrls, setMediaUrls] = useState<Record<string, string>>({});
  const [rightsConfirmed, setRightsConfirmed] = useState<Record<string, boolean>>({});
  const [catalogVisible, setCatalogVisible] = useState(true);
  const [pendingCatalog, setPendingCatalog] = useState('');
  const [expandedSavedExercise, setExpandedSavedExercise] = useState('');
  const [editingExercise, setEditingExercise] = useState('');
  const [editName, setEditName] = useState('');
  const [editInstructions, setEditInstructions] = useState('');
  const savedNames = useMemo(() => new Set(exercises.map(({ name }) => findExerciseGif(name)?.name ?? name)), [exercises]);

  const reload = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client || !session?.user.id) {
      setError('Conecte o ambiente Supabase para abrir a biblioteca privada.');
      setLoading(false);
      return;
    }
    setError('');
    const nextWorkspaceId = await getCoachWorkspaceId(client, session.user.id);
    const rows = await listTrainingExercises(client, nextWorkspaceId);
    setWorkspaceId(nextWorkspaceId);
    setExercises(rows);
  }, [session?.user.id]);

  useEffect(() => {
    let active = true;
    void (async () => {
      setLoading(true);
      try {
        await reload();
      } catch (loadError) {
        if (active) setError(errorMessage(loadError));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [reload]);

  async function saveExercise() {
    const client = getSupabaseClient();
    if (!client || !session?.user.id) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await createTrainingExercise(client, session.user.id, name, instructions);
      setName('');
      setInstructions('');
      setNotice('Exercício incluído no catálogo.');
      await reload();
    } catch (saveError) {
      setError(errorMessage(saveError));
    } finally {
      setSaving(false);
    }
  }

  async function saveCatalogExercise(exercise: CatalogExercise) {
    const client = getSupabaseClient();
    if (!client || !workspaceId || pendingCatalog || savedNames.has(exercise.name)) return;
    setPendingCatalog(exercise.name);
    setError('');
    setNotice('');
    try {
      const record = await addCatalogExercise(client, workspaceId, exercise.name);
      setExercises((current) => current.some(({ id }) => id === record.id) ? current : [...current, record]);
      setNotice(`${record.name} foi salvo em Meus exercícios.`);
    } catch (saveError) {
      setError(errorMessage(saveError));
    } finally {
      setPendingCatalog('');
    }
  }

  async function saveMedia(exerciseId: string) {
    const client = getSupabaseClient();
    if (!client) return;
    const source = parseMediaSource(mediaUrls[exerciseId] ?? '');
    if (!source) {
      setError('Use um link seguro do YouTube ou um link HTTPS direto para um arquivo MP4.');
      return;
    }
    if (!rightsConfirmed[exerciseId]) {
      setError('Confirme que você tem autorização para usar esta mídia.');
      return;
    }
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await addTrainingExerciseMedia(client, exerciseId, source);
      setMediaUrls((current) => ({ ...current, [exerciseId]: '' }));
      setRightsConfirmed((current) => ({ ...current, [exerciseId]: false }));
      setNotice('Link recebido. Aprove a mídia depois da conferência para liberá-la no treino.');
      await reload();
    } catch (saveError) {
      setError(errorMessage(saveError));
    } finally {
      setSaving(false);
    }
  }

  async function approveMedia(mediaId: string) {
    const client = getSupabaseClient();
    if (!client) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await approveTrainingExerciseMedia(client, mediaId);
      setNotice('Mídia aprovada e disponível para prescrição.');
      await reload();
    } catch (saveError) {
      setError(errorMessage(saveError));
    } finally {
      setSaving(false);
    }
  }

  async function saveExerciseEdit() {
    const client = getSupabaseClient(); if (!client || !editingExercise) return;
    setSaving(true); setError('');
    try {
      await trainingAction(client, 'exercise', { target_exercise: editingExercise, exercise_name: editName, exercise_instructions: editInstructions });
      setEditingExercise(''); setNotice('Exercício atualizado. Fichas publicadas mantêm os dados anteriores.'); await reload();
    } catch (e) { setError(errorMessage(e)); } finally { setSaving(false); }
  }

  return (
    <SafeAreaView style={styles.page}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <PageTitle eyebrow="ÁREA DO PERSONAL" title="Biblioteca de exercícios" subtitle="Encontre demonstrações e escolha os exercícios para seus treinos." />
        <CatalogTabs catalogVisible={catalogVisible} onChange={setCatalogVisible} />
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        {notice ? <Text accessibilityRole="status" style={styles.notice}>{notice}</Text> : null}

        {catalogVisible ? (
          <View style={styles.card}>
            <ExerciseCatalogBrowser
              onSelect={(exercise) => void saveCatalogExercise(exercise)}
              actionLabel="Salvar"
              disabled={loading || !workspaceId}
              pendingName={pendingCatalog}
              isSaved={(exercise) => savedNames.has(exercise.name)}
            />
          </View>
        ) : <>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Novo exercício</Text>
          <Field label="Nome do exercício" value={name} onChangeText={setName} placeholder="Ex.: Agachamento goblet" />
          <Field label="Orientações" value={instructions} onChangeText={setInstructions} placeholder="Pontos de execução e cuidados" multiline />
          <PrimaryButton label={saving ? 'Salvando…' : 'Salvar exercício'} disabled={saving || !name.trim()} onPress={() => void saveExercise()} />
        </View>

        {loading ? <ActivityIndicator accessibilityLabel="Carregando biblioteca" color={colors.purple} style={styles.loader} /> : null}
        {!loading && exercises.length === 0 ? <View style={styles.emptyCard}><Text style={styles.body}>O catálogo deste espaço ainda está vazio. Cadastre o primeiro exercício acima.</Text></View> : null}

        {exercises.map((exercise) => (
          <View key={exercise.id} style={styles.card}>
            <Text style={styles.cardTitle}>{exercise.name}</Text>
            {exercise.instructions ? <Text style={styles.body}>{exercise.instructions}</Text> : null}
            {editingExercise === exercise.id ? <>
              <Field label="Nome do exercício" value={editName} onChangeText={(v) => setEditName(v.slice(0,160))} />
              <Field label="Instruções padrão" value={editInstructions} onChangeText={(v) => setEditInstructions(v.slice(0,4000))} multiline />
              <PrimaryButton label="Salvar alterações" disabled={saving || !editName.trim()} onPress={() => void saveExerciseEdit()} />
              <Pressable accessibilityRole="button" onPress={() => setEditingExercise('')} style={styles.previewButton}><Text style={styles.previewText}>Cancelar</Text></Pressable>
            </> : <Pressable accessibilityRole="button" onPress={() => { setEditingExercise(exercise.id); setEditName(exercise.name); setEditInstructions(exercise.instructions); }} style={styles.previewButton}>
              <Text style={styles.previewText}>Editar exercício</Text></Pressable>}
            <ExerciseDemonstration
              name={exercise.name}
              expanded={expandedSavedExercise === exercise.id}
              onToggle={() => setExpandedSavedExercise(expandedSavedExercise === exercise.id ? '' : exercise.id)}
            />
            {(exercise.training_exercise_media ?? []).map((media) => (
              <View key={media.id} style={styles.mediaRow}>
                <View style={styles.mediaCopy}>
                  <Text style={styles.mediaSource}>{media.provider === 'youtube' ? 'YouTube' : 'Arquivo MP4'}</Text>
                  <Text style={styles.bodySmall} numberOfLines={2}>{media.source_url}</Text>
                  <Text style={[styles.status, media.approval_status === 'approved' ? styles.statusApproved : styles.statusPending]}>
                    {media.approval_status === 'approved' ? 'Aprovada' : media.approval_status === 'rejected' ? 'Rejeitada' : 'Aguardando aprovação'}
                  </Text>
                </View>
                {media.approval_status === 'pending' && media.rights_confirmed
                  ? <Pressable accessibilityRole="button" disabled={saving} onPress={() => void approveMedia(media.id)} style={styles.smallButton}><Text style={styles.smallButtonText}>Aprovar</Text></Pressable>
                  : null}
              </View>
            ))}
            <Field
              label={`Link de mídia para ${exercise.name}`}
              value={mediaUrls[exercise.id] ?? ''}
              onChangeText={(value) => setMediaUrls((current) => ({ ...current, [exercise.id]: value }))}
              placeholder="YouTube Shorts, YouTube ou HTTPS .mp4"
            />
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: Boolean(rightsConfirmed[exercise.id]) }}
              onPress={() => setRightsConfirmed((current) => ({ ...current, [exercise.id]: !current[exercise.id] }))}
              style={styles.checkRow}
            >
              <View style={[styles.checkbox, rightsConfirmed[exercise.id] && styles.checkboxChecked]}><Text style={styles.checkboxMark}>{rightsConfirmed[exercise.id] ? '✓' : ''}</Text></View>
              <Text style={styles.bodySmall}>Tenho autorização para usar esta mídia no treino.</Text>
            </Pressable>
            <PrimaryButton label={saving ? 'Salvando…' : 'Enviar link para revisão'} disabled={saving || !(mediaUrls[exercise.id] ?? '').trim()} onPress={() => void saveMedia(exercise.id)} />
          </View>
        ))}
        </>}

        <View style={styles.noteCard}>
          <Text style={styles.cardTitle}>Prescrição</Text>
          <Text style={styles.body}>Somente alunos que aceitaram o convite aparecem para prescrição. A mídia fica fora da ficha até a aprovação.</Text>
          <PrimaryButton label="Montar treino para um aluno" onPress={() => router.push('/routine')} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function CatalogTabs({ catalogVisible, onChange }: { catalogVisible: boolean; onChange: (visible: boolean) => void }) {
  return (
    <View style={styles.catalogTabs}>
      {([true, false] as const).map((visible) => (
        <Pressable
          key={String(visible)}
          accessibilityRole="button"
          aria-pressed={catalogVisible === visible}
          onPress={() => onChange(visible)}
          style={[styles.previewButton, catalogVisible === visible && styles.choiceSelected]}
        >
          <Text style={styles.previewText}>{visible ? 'Catálogo' : 'Meus exercícios'}</Text>
        </Pressable>
      ))}
    </View>
  );
}

type DraftRoutineItem = {
  key: string;
  exerciseId: string;
  exerciseName: string;
  instructions: string;
  sets: string;
  reps: string;
  load: string;
  restSeconds: string;
  approvedMedia: TrainingExerciseMedia[];
  demonstration: string;
  shortUrl: string;
  shortRightsConfirmed: boolean;
  showPreview: boolean;
  observation?: string;
  sourceItemId?: string;
  recommendation?: CatalogRecommendation | null;
};


export function RoutineEditorScreen() {
  const { session } = useAuth();
  const params = useLocalSearchParams<{ studentId?: string; routineId?: string; draftId?: string; duplicate?: string }>();
  const [routineId, setRoutineId] = useState<string | null>(null);
  const [baseVersion, setBaseVersion] = useState<string | null>(null);
  const [draftRecord, setDraftRecord] = useState<{ id: string; revision: number } | null>(null);
  const [days, setDays] = useState<number[]>([]);
  const [reviewing, setReviewing] = useState(false);
  const [validationShown, setValidationShown] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [initialized, setInitialized] = useState(false);
  const request = useRef<{ signature: string; id: string } | null>(null);
  const baseline = useRef('');
  usePreventRemove(dirty, ({ repeat }) => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      if (window.confirm('Sair sem salvar as alterações?')) repeat();
    } else Alert.alert('Alterações não salvas', 'Deseja sair sem salvar?', [
      { text: 'Continuar editando', style: 'cancel' }, { text: 'Sair', style: 'destructive', onPress: repeat },
    ]);
  });
  const scrollView = useRef<ComponentRef<typeof ScrollView>>(null);
  const nextItemNumber = useRef(0);
  const scrollToItem = useRef('');
  const publishing = useRef(false);
  const [students, setStudents] = useState<Array<{ id: string; full_name: string; email: string | null }>>([]);
  const [exercises, setExercises] = useState<TrainingExercise[]>([]);
  const [studentId, setStudentId] = useState('');
  const [studentQuery, setStudentQuery] = useState('');
  const [exerciseQuery, setExerciseQuery] = useState('');
  const [title, setTitle] = useState('Treino A');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<DraftRoutineItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [catalogVisible, setCatalogVisible] = useState(true);
  const [pendingCatalog, setPendingCatalog] = useState('');
  const [workspaceId, setWorkspaceId] = useState('');

  const reload = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client || !session?.user.id) throw new Error('Conecte o ambiente Supabase para prescrever um treino.');
    const workspaceId = await getCoachWorkspaceId(client, session.user.id);
    const [studentRows, exerciseRows] = await Promise.all([
      listActiveStudents(client, workspaceId),
      listTrainingExercises(client, workspaceId),
    ]);
    setStudents(studentRows);
    setExercises(exerciseRows);
    setWorkspaceId(workspaceId);
  }, [session?.user.id]);

  useEffect(() => {
    let active = true;
    void (async () => {
      setLoading(true);
      try {
        await reload();
      } catch (loadError) {
        if (active) setError(errorMessage(loadError));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [reload]);

  useEffect(() => {
    if (!workspaceId || initialized) return;
    let active = true;
    const client = getSupabaseClient();
    if (!client) return;
    void (async () => {
      const student = params.studentId ?? '';
      if (student) setStudentId(student);
      if (!student || (!params.routineId && !params.draftId)) { setInitialized(true); return; }
      const { routines, drafts } = await listCoachTrainingRoutines(client, workspaceId, student);
      if (!active) return;
      const draft = drafts.find((row) => params.draftId ? row.id === params.draftId : row.routine_id === params.routineId && !params.duplicate);
      if (draft) {
        const data = draft.editor_data;
        setTitle(String(data.title ?? '')); setNotes(String(data.notes ?? ''));
        setDays(Array.isArray(data.days) ? data.days as number[] : []);
        setItems(Array.isArray(data.items) ? (data.items as DraftRoutineItem[]).map((item) => {
          const current = exercises.find((exercise) => exercise.id === item.exerciseId);
          return { ...item, approvedMedia: (current?.training_exercise_media ?? []).filter((m) => m.approval_status === 'approved'),
            recommendation: current?.training_catalog_recommendations, showPreview: false };
        }) : []);
        setRoutineId(draft.routine_id); setBaseVersion(draft.base_version_id);
        setDraftRecord({ id: draft.id, revision: draft.revision });
      } else if (params.routineId) {
        const routine = routines.find((row) => row.id === params.routineId);
        const version = routine?.training_routine_versions.find((row) => row.id === routine.current_version_id);
        if (!routine || !version) throw new Error('Ficha indisponível.');
        setRoutineId(params.duplicate ? null : routine.id);
        setBaseVersion(params.duplicate ? null : version.id);
        setTitle(params.duplicate ? `${version.title} (cópia)` : version.title); setNotes(version.notes);
        setDays(params.duplicate ? [] : version.weekdays ?? []);
        setItems([...version.training_routine_items].sort((a,b) => a.position-b.position).map((item) => {
          const exercise = exercises.find((row) => row.id === item.exercise_id);
          return { key: item.id, sourceItemId: item.id, exerciseId: item.exercise_id, exerciseName: item.exercise_name,
            instructions: item.instructions, sets: String(item.sets), reps: item.reps, load: item.load,
            restSeconds: String(item.rest_seconds), observation: item.student_observation ?? '',
            approvedMedia: (exercise?.training_exercise_media ?? []).filter((m) => m.approval_status === 'approved'),
            demonstration: item.media_id ?? item.demonstration_kind ?? (findExerciseGif(item.exercise_name) ? 'gif' : 'none'),
            recommendation: exercise?.training_catalog_recommendations,
            shortUrl: '', shortRightsConfirmed: false, showPreview: false };
        }));
      }
      setInitialized(true);
    })().catch((e: unknown) => { if (active) { setError(errorMessage(e)); setInitialized(true); } });
    return () => { active = false; };
  }, [workspaceId, initialized, params.studentId, params.routineId, params.draftId, params.duplicate, exercises]);

  useEffect(() => {
    if (!initialized) return;
    const signature = JSON.stringify({ studentId, title, notes, days, items });
    if (!baseline.current) baseline.current = signature;
    setDirty(signature !== baseline.current);
  }, [initialized, studentId, title, notes, days, items]);

  async function saveDraft() {
    const client = getSupabaseClient();
    if (!client || !studentId) { setError('Selecione um aluno para salvar o rascunho.'); return; }
    setSaving(true); setError('');
    try {
      const saved = await saveTrainingDraft(client, { studentId, routineId, baseVersion,
        editor: { title, notes, days, items }, draftId: draftRecord?.id ?? null, revision: draftRecord?.revision ?? null });
      setDraftRecord({ id: saved.id, revision: saved.revision });
      baseline.current = JSON.stringify({ studentId, title, notes, days, items });
      setDirty(false); setNotice('Rascunho salvo.');
    } catch (e) { setError(errorMessage(e)); } finally { setSaving(false); }
  }

  function moveItem(index: number, delta: number) {
    setItems((current) => {
      const next = [...current]; const target = index + delta;
      if (target < 0 || target >= next.length) return current;
      [next[index], next[target]] = [next[target], next[index]]; return next;
    });
  }

  const visibleStudents = useMemo(() => {
    const query = studentQuery.trim().toLocaleLowerCase('pt-BR');
    return students.filter((student) => !query || `${student.full_name} ${student.email ?? ''}`.toLocaleLowerCase('pt-BR').includes(query));
  }, [students, studentQuery]);
  const visibleExercises = useMemo(() => {
    const query = normalizeExerciseName(exerciseQuery);
    return exercises.filter((exercise) => normalizeExerciseName(exercise.name).includes(query));
  }, [exercises, exerciseQuery]);

  function addExercise(exercise: TrainingExercise) {
    if (items.length >= 30) { setError('A ficha aceita até 30 exercícios.'); return; }
    const approvedMedia = (exercise.training_exercise_media ?? []).filter((item) => item.approval_status === 'approved');
    const key = `${exercise.id}-${++nextItemNumber.current}`;
    scrollToItem.current = key;
    setItems((current) => [...current, {
      key,
      exerciseId: exercise.id,
      exerciseName: exercise.name,
      instructions: exercise.instructions,
      sets: '3',
      reps: '10–12',
      load: '',
      restSeconds: '60',
      approvedMedia,
      recommendation: exercise.training_catalog_recommendations,
      demonstration: approvedMedia[0]?.id ?? (findExerciseGif(exercise.name) ? 'gif' : 'none'),
      shortUrl: '',
      shortRightsConfirmed: false,
      showPreview: false,
    }]);
    setExerciseQuery('');
  }

  function updateItem(key: string, patch: Partial<DraftRoutineItem>) {
    setItems((current) => current.map((item) => item.key === key ? { ...item, ...patch } : item));
  }

  async function selectFromCatalog(exercise: CatalogExercise) {
    const existing = exercises.find(({ name }) => normalizeExerciseName(name) === normalizeExerciseName(exercise.name));
    if (existing) {
      const client = getSupabaseClient();
      if (!client) return;
      try {
        const recommendation = await bindCatalogRecommendation(client, existing.id, exercise.name);
        addExercise({ ...existing, training_catalog_recommendations: recommendation ?? existing.training_catalog_recommendations });
      } catch (e) { setError(errorMessage(e)); }
      return;
    }
    const client = getSupabaseClient();
    if (!client || !workspaceId || pendingCatalog) return;
    setPendingCatalog(exercise.name);
    setError('');
    try {
      const record = await addCatalogExercise(client, workspaceId, exercise.name);
      setExercises((current) => current.some(({ id }) => id === record.id) ? current : [...current, record]);
      addExercise(record);
    } catch (saveError) {
      setError(errorMessage(saveError));
    } finally {
      setPendingCatalog('');
    }
  }

  async function publish() {
    if (publishing.current) return;
    setValidationShown(true);
    const client = getSupabaseClient();
    if (!client || !studentId) {
      setError('Selecione um aluno ativo para publicar.');
      return;
    }
    if (!title.trim() || title.trim().length > 160 || items.length < 1 || items.length > 30 || items.some((item) => !item.reps.trim() || !Number.isInteger(Number(item.sets)) || Number(item.sets) < 1 || Number(item.sets) > 30 || !item.restSeconds || Number(item.restSeconds) < 0 || Number(item.restSeconds) > 1800)) {
      setError('Preencha o nome do treino, as séries, as repetições e o descanso.');
      return;
    }
    const shortIds = new Map<string, string>();
    for (const item of items) {
      if (!exercises.some((exercise) => exercise.id === item.exerciseId)) {
        setError(`${item.exerciseName}: exercício indisponível. Substitua ou remova o item.`); return;
      }
      if (!['gif','none','short','recommended'].includes(item.demonstration)
        && !item.approvedMedia.some((media) => media.id === item.demonstration)) {
        setError(`${item.exerciseName}: mídia indisponível. Escolha outra demonstração.`); return;
      }
      if (item.demonstration !== 'short') continue;
      const videoId = parseYouTubeShort(item.shortUrl);
      if (!videoId || !item.shortRightsConfirmed) {
        setError(`${item.exerciseName}: informe um link válido do YouTube Shorts e confirme a autorização de uso.`);
        return;
      }
      shortIds.set(item.key, videoId);
    }
    publishing.current = true;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const preparedItems = [];
      for (const item of items) {
        let mediaId = item.approvedMedia.find((media) => media.id === item.demonstration)?.id ?? null;
        if (item.demonstration === 'recommended') {
          if (!item.recommendation || !item.shortRightsConfirmed) {
            throw new Error(`Confirme a autorização de uso do vídeo de ${item.exerciseName}.`);
          }
          mediaId = await prepareRecommendedTrainingMedia(client, item.exerciseId);
        }
        const shortId = shortIds.get(item.key);
        if (shortId) {
          try {
            mediaId = await prepareTrainingShort(client, item.exerciseId, shortId);
          } catch (mediaError) {
            throw new Error(`Não foi possível preparar o vídeo de ${item.exerciseName}. ${errorMessage(mediaError)}`);
          }
        }
        preparedItems.push({
          exerciseId: item.exerciseId,
          mediaId,
          sets: Number(item.sets),
          reps: item.reps.trim(),
          load: item.load.trim(),
          restSeconds: Number(item.restSeconds),
          observation: item.observation ?? '',
          demonstrationKind: item.demonstration === 'gif' ? 'gif' as const : item.demonstration === 'none' ? 'none' as const : 'media' as const,
          ...(item.sourceItemId ? { sourceItemId: item.sourceItemId } : {}),
        });
      }
      const input = { studentId, routineId, baseVersion, title, notes, items: preparedItems, days: [...days].sort(),
        draftId: draftRecord?.id ?? null, revision: draftRecord?.revision ?? null };
      const signature = JSON.stringify(input);
      if (request.current?.signature !== signature) request.current = { signature, id: createTrainingId() };
      const publication = await publishTrainingRoutineV2(client, { ...input, requestId: request.current.id });
      const selectedStudent = students.find((student) => student.id === studentId);
      setNotice(`Versão publicada para ${selectedStudent?.full_name ?? 'o aluno'}. Código da versão: ${publication.version_id.slice(0, 8)}.`);
      setRoutineId(publication.routine_id); setBaseVersion(publication.version_id); setDraftRecord(null);
      setReviewing(false); setDirty(false); baseline.current = JSON.stringify({ studentId, title, notes, days, items });
    } catch (publishError) {
      setError(errorMessage(publishError));
    } finally {
      publishing.current = false;
      setSaving(false);
    }
  }

  return (
    <SafeAreaView style={styles.page}>
      <ScrollView ref={scrollView} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <PageTitle eyebrow="ÁREA DO PERSONAL" title="Montar treino" subtitle="A ficha publicada recebe uma versão única e fica vinculada ao aluno selecionado." />

        <View style={styles.card}>
          <Text style={styles.cardTitle}>1. Escolha o aluno</Text>
          {!routineId && !draftRecord ? <Field label="Buscar aluno ativo" value={studentQuery} onChangeText={setStudentQuery} placeholder="Nome ou e-mail" /> : null}
          {loading ? <ActivityIndicator color={colors.purple} /> : null}
          {!loading && students.length === 0 ? (
            <View style={styles.emptyNotice}>
              <Text style={styles.body}>Nenhum aluno aceitou um convite ainda. Envie um convite e volte quando o vínculo estiver ativo.</Text>
              <PrimaryButton label="Convidar aluno" onPress={() => router.push('/invite-student')} />
            </View>
          ) : null}
          {(routineId || draftRecord ? students.filter((student) => student.id === studentId) : visibleStudents.slice(0, 8)).map((student) => (
            <Pressable key={student.id} accessibilityRole="radio" accessibilityState={{ checked: student.id === studentId }} onPress={() => setStudentId(student.id)} style={[styles.choiceRow, studentId === student.id && styles.choiceSelected]}>
              <View style={styles.choiceDot}>{studentId === student.id ? <View style={styles.choiceDotFill} /> : null}</View>
              <View style={styles.mediaCopy}><Text style={styles.choiceTitle}>{student.full_name}</Text><Text style={styles.bodySmall}>{student.email ?? 'E-mail não informado'}</Text></View>
            </Pressable>
          ))}
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>2. Prescreva a rotina</Text>
          <Field label="Nome do treino" value={title} onChangeText={(v) => setTitle(v.slice(0,160))} placeholder="Ex.: Treino A" />
          {validationShown && !title.trim() ? <Text style={styles.error}>Informe o nome do treino.</Text> : null}
          <Field label="Orientação geral" value={notes} onChangeText={(v) => setNotes(v.slice(0,4000))} placeholder="Notas para este treino" multiline />
          <Text style={styles.fieldLabel}>Dias da semana</Text>
          <View style={styles.catalogTabs}>{WEEKDAYS.map((label, index) => <Pressable key={label} accessibilityRole="checkbox"
            accessibilityState={{ checked: days.includes(index + 1) }} style={[styles.previewButton, days.includes(index + 1) && styles.choiceSelected]}
            onPress={() => setDays((current) => current.includes(index + 1) ? current.filter((d) => d !== index + 1) : [...current, index + 1].sort())}>
            <Text style={styles.previewText}>{label}</Text></Pressable>)}</View>
          <Text style={styles.bodySmall}>{trainingDayLabels(days)}</Text>
          <CatalogTabs catalogVisible={catalogVisible} onChange={setCatalogVisible} />
          {catalogVisible ? (
            <ExerciseCatalogBrowser
              onSelect={(exercise) => void selectFromCatalog(exercise)}
              savedLabel="Na rotina"
              isSaved={(exercise) => items.some(({ exerciseName }) => findExerciseGif(exerciseName)?.name === exercise.name)}
              pendingName={pendingCatalog}
              disabled={saving || !workspaceId}
            />
          ) : <>
          <Field label="Buscar nos meus exercícios" value={exerciseQuery} onChangeText={setExerciseQuery} placeholder="Comece a digitar" />
          {visibleExercises.slice(0, 8).map((exercise) => (
            <Pressable key={exercise.id} accessibilityRole="button" disabled={saving} onPress={() => addExercise(exercise)} style={styles.exerciseChoice}>
              <Text style={styles.choiceTitle}>{exercise.name}</Text>
              <Text style={styles.smallButtonText}>Adicionar</Text>
            </Pressable>
          ))}
          {!visibleExercises.length && !loading ? <Text style={styles.body}>Nenhum exercício salvo corresponde à busca.</Text> : null}
          </>}
        </View>

        {items.map((item, index) => (
          <View key={item.key} style={styles.card} onLayout={({ nativeEvent }) => {
            if (scrollToItem.current !== item.key) return;
            scrollToItem.current = '';
            scrollView.current?.scrollTo({ y: Math.max(0, nativeEvent.layout.y - spacing.sm), animated: true });
          }}>
            <View style={styles.itemHeader}>
              <Text style={styles.cardTitle}>{index + 1}. {item.exerciseName}</Text>
              <Pressable accessibilityRole="button" disabled={saving} onPress={() => setItems((current) => current.filter((row) => row.key !== item.key))}><Text style={styles.removeText}>Remover</Text></Pressable>
            </View>
            <View style={styles.catalogTabs}>
              <Pressable accessibilityRole="button" disabled={index === 0} onPress={() => moveItem(index, -1)} style={styles.previewButton}><Text style={styles.previewText}>Mover para cima</Text></Pressable>
              <Pressable accessibilityRole="button" disabled={index === items.length - 1} onPress={() => moveItem(index, 1)} style={styles.previewButton}><Text style={styles.previewText}>Mover para baixo</Text></Pressable>
            </View>
            {item.instructions ? <Text style={styles.body}>{item.instructions}</Text> : null}
            {!exercises.some((exercise) => exercise.id === item.exerciseId) ? <Text style={styles.error}>Exercício indisponível. Remova e selecione um substituto.</Text> : null}
            {item.sourceItemId && exercises.some((exercise) => exercise.id === item.exerciseId
              && (exercise.name !== item.exerciseName || exercise.instructions !== item.instructions)) ? <Pressable accessibilityRole="button" style={styles.previewButton}
              onPress={() => { const current = exercises.find((exercise) => exercise.id === item.exerciseId);
                if (current) updateItem(item.key, { sourceItemId: undefined, exerciseName: current.name, instructions: current.instructions }); }}>
              <Text style={styles.previewText}>Usar dados atuais da biblioteca</Text></Pressable> : null}
            <Field label="Observação para este aluno" value={item.observation ?? ''} onChangeText={(value) => updateItem(item.key, { observation: value.slice(0, 1000) })} multiline />
            <RoutineDemonstrationPicker
              item={item}
              disabled={saving}
              onChange={(patch) => updateItem(item.key, patch)}
              onToggle={() => setItems((current) => current.map((row) => ({
                ...row,
                showPreview: row.key === item.key && !row.showPreview,
              })))}
            />
            <View style={styles.inputGrid}>
              <Field label="Séries" value={item.sets} onChangeText={(value) => updateItem(item.key, { sets: value.replace(/\D/g, '').slice(0, 2) })} keyboardType="numeric" />
              <Field label="Repetições" value={item.reps} onChangeText={(value) => updateItem(item.key, { reps: value.slice(0, 60) })} placeholder="8–10" />
              <Field label="Carga" value={item.load} onChangeText={(value) => updateItem(item.key, { load: value.slice(0, 80) })} placeholder="Opcional" />
              <Field label="Descanso (s)" value={item.restSeconds} onChangeText={(value) => updateItem(item.key, { restSeconds: value.replace(/\D/g, '').slice(0, 4) })} keyboardType="numeric" />
            </View>
            {validationShown && (!item.reps.trim() || Number(item.sets) < 1 || Number(item.sets) > 30 || !item.restSeconds || Number(item.restSeconds) > 1800)
              ? <Text style={styles.error}>Informe de 1 a 30 séries, repetições e descanso de 0 a 1.800 segundos.</Text> : null}
          </View>
        ))}

        <PrimaryButton label={saving ? 'Salvando…' : 'Salvar rascunho'} disabled={saving || !studentId} onPress={() => void saveDraft()} />
        {draftRecord ? <Pressable accessibilityRole="button" disabled={saving} style={styles.previewButton} onPress={() => {
          const discard = async () => { const client = getSupabaseClient(); if (!client) return;
            setSaving(true); try { await trainingAction(client, 'discard', { draft_id: draftRecord.id, expected_revision: draftRecord.revision });
              setDraftRecord(null); setDirty(false); router.back(); } catch (e) { setError(errorMessage(e)); } finally { setSaving(false); } };
          if (Platform.OS === 'web' && typeof window !== 'undefined') { if (window.confirm('Descartar este rascunho?')) void discard(); }
          else Alert.alert('Descartar rascunho?', 'A versão publicada será preservada.', [{ text: 'Cancelar', style: 'cancel' }, { text: 'Descartar', onPress: () => void discard() }]);
        }}><Text style={styles.removeText}>Descartar rascunho</Text></Pressable> : null}
        {reviewing ? <View style={styles.card}><Text style={styles.cardTitle}>Revisar publicação</Text>
          <Text style={styles.body}>{students.find((s) => s.id === studentId)?.full_name} · {title}</Text>
          <Text style={styles.body}>{trainingDayLabels(days)}</Text>
          {items.map((item, i) => <Text key={item.key} style={styles.body}>{i + 1}. {item.exerciseName} · {item.sets} séries · {item.reps}</Text>)}
          <PrimaryButton label={saving ? 'Publicando…' : 'Confirmar publicação'} disabled={saving} onPress={() => void publish()} />
          <Pressable accessibilityRole="button" onPress={() => setReviewing(false)} style={styles.previewButton}><Text style={styles.previewText}>Voltar à edição</Text></Pressable>
        </View> : <PrimaryButton label="Revisar antes de publicar" disabled={saving || Boolean(pendingCatalog) || !studentId} onPress={() => setReviewing(true)} />}
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        {notice ? <Text accessibilityRole="status" style={styles.notice}>{notice}</Text> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function RoutineDemonstrationPicker({ item, disabled, onChange, onToggle }: {
  item: DraftRoutineItem;
  disabled: boolean;
  onChange: (patch: Partial<DraftRoutineItem>) => void;
  onToggle: () => void;
}) {
  const hasGif = Boolean(findExerciseGif(item.exerciseName));
  const isShort = item.demonstration === 'short';
  const shortId = isShort ? parseYouTubeShort(item.shortUrl) : null;
  const saved = item.approvedMedia.find((media) => media.id === item.demonstration);
  const choices = [
    ...(hasGif ? [{ value: 'gif', label: 'GIF do catálogo' }] : [{ value: 'none', label: 'Sem demonstração' }]),
    ...(hasGif ? [{ value: 'none', label: 'Sem demonstração' }] : []),
    ...(item.recommendation?.editorial_status === 'approved' && item.recommendation.embed_checked_at
      ? [{ value: 'recommended', label: 'Vídeo selecionado' }] : []),
    { value: 'short', label: 'YouTube Shorts' },
    ...item.approvedMedia.map((media) => ({
      value: media.id,
      label: media.provider === 'youtube' ? `YouTube salvo · ${media.video_id}` : `MP4 salvo · ${new Date(media.created_at).toLocaleDateString('pt-BR')}`,
    })),
  ];

  return (
    <View style={styles.demonstrationPicker}>
      <Text style={styles.fieldLabel}>Como fazer</Text>
      <View style={styles.catalogTabs}>
        {choices.map(({ value, label }) => (
          <Pressable
            key={value}
            accessibilityRole="radio"
            accessibilityState={{ checked: item.demonstration === value, disabled }}
            disabled={disabled}
            style={[styles.previewButton, styles.demonstrationChoice, item.demonstration === value && styles.choiceSelected]}
            onPress={() => onChange({ demonstration: value, showPreview: false, shortRightsConfirmed: false })}
          >
            <Text style={styles.previewText}>{label}</Text>
          </Pressable>
        ))}
      </View>
      {item.demonstration === 'recommended' && item.recommendation ? <>
        <Text style={styles.body}>{item.recommendation.channel} · {item.recommendation.duration_seconds} s</Text>
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: item.shortRightsConfirmed }}
          onPress={() => onChange({ shortRightsConfirmed: !item.shortRightsConfirmed })} style={styles.checkRow}>
          <Text style={styles.previewText}>{item.shortRightsConfirmed ? 'Autorização confirmada' : 'Confirmar autorização de uso deste vídeo'}</Text>
        </Pressable>
      </> : null}
      {isShort ? (
        <>
          <Field
            label={`Link do YouTube Shorts para ${item.exerciseName}`}
            value={item.shortUrl}
            onChangeText={(shortUrl) => onChange({ shortUrl, showPreview: false, shortRightsConfirmed: false })}
            placeholder="https://www.youtube.com/shorts/…"
            keyboardType="url"
            editable={!disabled}
          />
          {item.shortUrl.trim() && !shortId ? <Text style={styles.error}>Cole o endereço do Short ou o link curto de compartilhamento do YouTube.</Text> : null}
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: item.shortRightsConfirmed, disabled }}
            disabled={disabled}
            style={[styles.checkRow, styles.demonstrationCheck]}
            onPress={() => onChange({ shortRightsConfirmed: !item.shortRightsConfirmed })}
          >
            <View style={[styles.checkbox, item.shortRightsConfirmed && styles.checkboxChecked]}>
              <Text style={styles.checkboxMark}>{item.shortRightsConfirmed ? '✓' : ''}</Text>
            </View>
            <Text style={styles.bodySmall}>Tenho autorização para usar este vídeo no treino.</Text>
          </Pressable>
        </>
      ) : null}
      {(!isShort || shortId) && (
        <ExerciseDemonstration
          name={item.exerciseName}
          provider={item.demonstration === 'recommended' ? 'youtube' : shortId ? 'youtube' : saved?.provider}
          url={item.demonstration === 'recommended' && item.recommendation ? `https://www.youtube.com/shorts/${item.recommendation.video_id}` : shortId ? `https://www.youtube.com/shorts/${shortId}` : saved?.source_url}
          videoId={item.demonstration === 'recommended' ? item.recommendation?.video_id : shortId ?? saved?.video_id}
          showGif={item.demonstration !== 'none'}
          expanded={item.showPreview}
          onToggle={onToggle}
        />
      )}
    </View>
  );
}

function RoutineCard({ routine, expandedItemId, setExpandedItemId, selected, onSelect }: {
  routine: StudentTrainingRoutine;
  expandedItemId: string;
  setExpandedItemId: (id: string) => void;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <View style={styles.card}>
      <View style={styles.routineHeader}>
        <View style={styles.mediaCopy}><Text style={styles.cardTitle}>{routine.title}</Text><Text style={styles.bodySmall}>Versão {routine.version} · {new Date(routine.publishedAt).toLocaleDateString('pt-BR')}</Text></View>
        <Text style={styles.publishedTag}>ATUAL</Text>
      </View>
      <Text style={styles.bodySmall}>{trainingDayLabels(routine.days)}</Text>
      {routine.notes ? <Text style={styles.body}>{routine.notes}</Text> : null}
      {routine.items.map((item: StudentTrainingItem) => {
        const expanded = expandedItemId === item.id;
        return (
          <View key={item.id} style={styles.studentExercise}>
            <View style={styles.exerciseIndex}><Text style={styles.exerciseIndexText}>{item.position}</Text></View>
            <View style={styles.exerciseDetails}>
              <Text style={styles.choiceTitle}>{item.exerciseName}</Text>
              <Text style={styles.bodySmall}>{item.sets} séries · {item.reps} repetições{item.load ? ` · ${item.load}` : ''}</Text>
              <Text style={styles.bodySmall}>Descanso: {item.restSeconds} s</Text>
              {item.observation ? <Text style={styles.body}>Observação para este aluno: {item.observation}</Text> : null}
              {item.instructions ? <Text style={styles.body}>{item.instructions}</Text> : null}
              <ExerciseDemonstration
                name={item.exerciseName}
                provider={item.mediaProvider}
                url={item.mediaUrl}
                videoId={item.mediaVideoId}
                showGif={item.demonstrationKind !== 'none'}
                expanded={expanded}
                onToggle={() => setExpandedItemId(expanded ? '' : item.id)}
              />
            </View>
          </View>
        );
      })}
      <Pressable
        accessibilityRole="radio"
        accessibilityState={{ checked: selected }}
        onPress={onSelect}
        style={[styles.previewButton, selected && styles.choiceSelected]}
      >
        <Text style={styles.previewText}>{selected ? 'Selecionada para executar' : 'Executar esta rotina'}</Text>
      </Pressable>
    </View>
  );
}

export function StudentTrainingScreen() {
  const { session, isOffline } = useAuth();
  const [routines, setRoutines] = useState<StudentTrainingRoutine[]>([]);
  const [selectedRoutineId, setSelectedRoutineId] = useState('');
  const [expandedItemId, setExpandedItemId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [stale, setStale] = useState(false);

  const reload = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client || !session?.user.id) {
      setError('Conecte o ambiente Supabase para abrir seus treinos.');
      setRoutines([]);
      return;
    }
    const plan = await getMyTrainingPlan(client);
    const nextRoutines = Array.isArray(plan) ? plan : [];
    setRoutines(nextRoutines);
    setSelectedRoutineId((current) => nextRoutines.some((routine) => routine.routineId === current)
      ? current
      : routinesForToday(nextRoutines)[0]?.routineId ?? nextRoutines[0]?.routineId ?? '');
    setExpandedItemId('');
    setError('');
    setStale(false);
  }, [session?.user.id]);

  useFocusEffect(useCallback(() => {
    let active = true;
    const refreshPlan = async () => {
      if (isOffline) { setStale(true); setLoading(false); return; }
      setLoading(true);
      try {
        await reload();
      } catch (loadError) {
        if (active) { setStale(true); setError(errorMessage(loadError)); }
      } finally {
        if (active) setLoading(false);
      }
    };
    void refreshPlan();
    const subscription = AppState.addEventListener('change', (state) => { if (state === 'active') void refreshPlan(); });
    return () => { active = false; subscription.remove(); };
  }, [reload, isOffline]));

  async function refresh() {
    setLoading(true);
    try {
      await reload();
    } catch (loadError) {
      setStale(true); setError(errorMessage(loadError));
    } finally {
      setLoading(false);
    }
  }

  const selectedRoutine = routines.find((routine) => routine.routineId === selectedRoutineId) ?? routines[0] ?? null;

  return (
    <SafeAreaView style={styles.page}>
      <ScrollView contentContainerStyle={styles.content}>
        <PageTitle eyebrow="SEU TREINO" title="Treinos publicados" subtitle="Aqui aparecem as versões atuais enviadas pela sua personal." />
        {isOffline || stale ? <View style={styles.emptyNotice}><Text style={styles.body}>A agenda pode estar desatualizada. Uma sessão salva neste aparelho pode ser retomada abaixo.</Text></View> : null}
        {!isOffline ? <Pressable accessibilityRole="button" onPress={() => void refresh()} style={styles.refreshButton}><Text style={styles.previewText}>Atualizar treinos</Text></Pressable> : null}
        {loading ? <ActivityIndicator accessibilityLabel="Carregando treinos" color={colors.purple} style={styles.loader} /> : null}
        {!loading && !error && routines.length === 0 ? (
          <View style={styles.emptyCard}><Text style={styles.cardTitle}>Ainda sem treino publicado</Text><Text style={styles.body}>Quando a Sâmera publicar sua rotina, a versão aparece aqui com as orientações e os vídeos aprovados.</Text></View>
        ) : null}
        {routines.map((routine) => (
          <RoutineCard
            key={routine.routineId}
            routine={routine}
            expandedItemId={expandedItemId}
            setExpandedItemId={setExpandedItemId}
            selected={selectedRoutine?.routineId === routine.routineId}
            onSelect={() => setSelectedRoutineId(routine.routineId)}
          />
        ))}
        {session?.user.id ? (
          <TrainingSessionRunner userId={session.user.id} routine={selectedRoutine} client={getSupabaseClient()} offline={isOffline} />
        ) : null}
        {session?.user.id && !isOffline ? <StudentTrainingHistory client={getSupabaseClient()} userId={session.user.id} /> : null}
        {isOffline ? <Text style={styles.bodySmall}>O histórico completo volta a aparecer quando a conexão for restaurada.</Text> : null}
        {error && !isOffline ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.canvas },
  content: { width: '100%', maxWidth: 760, alignSelf: 'center', padding: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.md },
  heading: { gap: spacing.xs, marginBottom: spacing.sm },
  eyebrow: { color: colors.purpleDark, fontSize: 12, fontWeight: '700', letterSpacing: 0.6 },
  title: { color: colors.ink, fontSize: 28, lineHeight: 34, fontWeight: '700' },
  subtitle: { color: colors.muted, fontSize: 15, lineHeight: 22 },
  card: { backgroundColor: colors.surface, borderColor: colors.line, borderWidth: 1, borderRadius: radius.md, padding: spacing.md, gap: spacing.md },
  cardTitle: { color: colors.ink, fontSize: 17, fontWeight: '700', lineHeight: 23 },
  body: { color: colors.muted, fontSize: 14, lineHeight: 21 },
  bodySmall: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  field: { flex: 1, minWidth: 140, gap: spacing.xs },
  fieldLabel: { color: colors.ink, fontSize: 13, fontWeight: '600' },
  input: { minHeight: 46, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, paddingHorizontal: spacing.md, color: colors.ink, fontSize: 15 },
  multilineInput: { minHeight: 78, paddingTop: spacing.sm, textAlignVertical: 'top' },
  primaryButton: { minHeight: 48, borderRadius: radius.sm, backgroundColor: colors.purple, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.md },
  primaryButtonText: { color: colors.surface, fontSize: 14, fontWeight: '700' },
  disabledButton: { opacity: 0.48 },
  loader: { padding: spacing.md },
  emptyCard: { backgroundColor: colors.surface, borderColor: colors.line, borderWidth: 1, borderRadius: radius.md, padding: spacing.lg, gap: spacing.sm },
  noteCard: { backgroundColor: '#F1E9FA', borderRadius: radius.md, padding: spacing.md, gap: spacing.md },
  mediaRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm, borderTopWidth: 1, borderTopColor: colors.line },
  mediaCopy: { flex: 1, gap: 3 },
  mediaSource: { color: colors.ink, fontSize: 13, fontWeight: '700' },
  status: { fontSize: 12, fontWeight: '700' },
  statusApproved: { color: colors.success },
  statusPending: { color: colors.warning },
  smallButton: { minHeight: 38, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F1E9FA', borderRadius: radius.sm, paddingHorizontal: spacing.md },
  smallButtonText: { color: colors.purpleDark, fontSize: 13, fontWeight: '700' },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  checkbox: { width: 22, height: 22, borderRadius: 6, borderWidth: 1, borderColor: colors.muted, alignItems: 'center', justifyContent: 'center' },
  checkboxChecked: { backgroundColor: colors.purple, borderColor: colors.purple },
  checkboxMark: { color: colors.surface, fontSize: 13, fontWeight: '700' },
  error: { color: colors.danger, fontSize: 14, lineHeight: 20 },
  notice: { color: colors.success, fontSize: 14, lineHeight: 20, fontWeight: '600' },
  workspaceHint: { color: colors.muted, fontSize: 11, textAlign: 'center' },
  emptyNotice: { gap: spacing.sm, padding: spacing.sm, backgroundColor: colors.canvas, borderRadius: radius.sm },
  choiceRow: { minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderWidth: 1, borderColor: colors.line, borderRadius: radius.sm, paddingHorizontal: spacing.sm },
  choiceSelected: { borderColor: colors.purple, backgroundColor: '#F7F0FF' },
  choiceDot: { width: 18, height: 18, borderRadius: 9, borderWidth: 1, borderColor: colors.muted, alignItems: 'center', justifyContent: 'center' },
  choiceDotFill: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.purple },
  choiceTitle: { color: colors.ink, fontSize: 14, fontWeight: '700' },
  exerciseChoice: { minHeight: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.line, paddingVertical: spacing.xs },
  itemHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  removeText: { color: colors.danger, fontSize: 13, fontWeight: '600' },
  inputGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  previewButton: { minHeight: 42, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm, backgroundColor: '#F1E9FA', paddingHorizontal: spacing.md },
  catalogTabs: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  demonstrationPicker: { gap: spacing.sm, paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.line },
  demonstrationChoice: { minHeight: 44, borderWidth: 1, borderColor: colors.line },
  demonstrationCheck: { minHeight: 44 },
  previewText: { color: colors.purpleDark, fontSize: 14, fontWeight: '700' },
  routineHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  publishedTag: { color: colors.success, fontSize: 10, fontWeight: '700', letterSpacing: 0.4 },
  studentExercise: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: spacing.md },
  exerciseIndex: { width: 28, height: 28, borderRadius: 14, backgroundColor: '#F1E9FA', alignItems: 'center', justifyContent: 'center' },
  exerciseIndexText: { color: colors.purpleDark, fontSize: 12, fontWeight: '700' },
  exerciseDetails: { flex: 1, gap: spacing.sm },
  refreshButton: { minHeight: 42, alignSelf: 'flex-start', justifyContent: 'center', borderRadius: radius.sm, paddingHorizontal: spacing.md, backgroundColor: '#F1E9FA' },
});
