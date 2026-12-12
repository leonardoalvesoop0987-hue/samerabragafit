import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';

import { colors, radius, spacing } from '@/constants/theme';
import { useAuth } from '@/features/auth/auth-context';
import { getCoachWorkspaceId } from '@/features/coach/student-service';
import { getSupabaseClient } from '@/lib/supabase';
import {
  addCatalogExercise,
  addTrainingExerciseMedia,
  approveTrainingExerciseMedia,
  createTrainingExercise,
  getMyTrainingPlan,
  listActiveStudents,
  listTrainingExercises,
  parseMediaSource,
  publishTrainingRoutine,
  type StudentTrainingItem,
  type StudentTrainingRoutine,
  type TrainingExercise,
} from './training-service';
import { ExerciseCatalogBrowser } from './exercise-catalog-browser';
import { ExerciseDemonstration } from './exercise-demonstration';
import { findExerciseGif, normalizeExerciseName, type CatalogExercise } from './exercise-gif-catalog';
import { TrainingSessionRunner } from './training-session-runner';
import { StudentTrainingHistory } from './training-history';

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

function Field({ label, value, onChangeText, placeholder, multiline = false, keyboardType = 'default' }: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  multiline?: boolean;
  keyboardType?: 'default' | 'numeric' | 'decimal-pad';
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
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
        {workspaceId ? <Text style={styles.workspaceHint}>Dados carregados do espaço conectado.</Text> : null}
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
  mediaId: string | null;
  mediaProvider: 'youtube' | 'mp4' | null;
  mediaUrl: string | null;
  mediaVideoId: string | null;
  showPreview: boolean;
};

export function RoutineEditorScreen() {
  const { session } = useAuth();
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

  const visibleStudents = useMemo(() => {
    const query = studentQuery.trim().toLocaleLowerCase('pt-BR');
    return students.filter((student) => !query || `${student.full_name} ${student.email ?? ''}`.toLocaleLowerCase('pt-BR').includes(query));
  }, [students, studentQuery]);
  const visibleExercises = useMemo(() => {
    const query = normalizeExerciseName(exerciseQuery);
    return exercises.filter((exercise) => normalizeExerciseName(exercise.name).includes(query));
  }, [exercises, exerciseQuery]);

  function addExercise(exercise: TrainingExercise) {
    const media = (exercise.training_exercise_media ?? []).find((item) => item.approval_status === 'approved');
    setItems((current) => [...current, {
      key: `${exercise.id}-${Date.now()}`,
      exerciseId: exercise.id,
      exerciseName: exercise.name,
      instructions: exercise.instructions,
      sets: '3',
      reps: '10–12',
      load: '',
      restSeconds: '60',
      mediaId: media?.id ?? null,
      mediaProvider: media?.provider ?? null,
      mediaUrl: media?.source_url ?? null,
      mediaVideoId: media?.video_id ?? null,
      showPreview: false,
    }]);
    setExerciseQuery('');
  }

  function updateItem(key: string, patch: Partial<DraftRoutineItem>) {
    setItems((current) => current.map((item) => item.key === key ? { ...item, ...patch } : item));
  }

  async function selectFromCatalog(exercise: CatalogExercise) {
    const existing = exercises.find(({ name }) => findExerciseGif(name)?.name === exercise.name);
    if (existing) {
      addExercise(existing);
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
    const client = getSupabaseClient();
    if (!client || !studentId) {
      setError('Selecione um aluno ativo para publicar.');
      return;
    }
    if (!title.trim() || items.length === 0 || items.some((item) => !item.reps.trim() || !Number(item.sets) || Number(item.restSeconds) < 0)) {
      setError('Preencha o nome do treino, as séries, as repetições e o descanso.');
      return;
    }
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const publication = await publishTrainingRoutine(client, {
        studentId,
        title,
        notes,
        items: items.map((item) => ({
          exerciseId: item.exerciseId,
          mediaId: item.mediaId,
          sets: Number(item.sets),
          reps: item.reps.trim(),
          load: item.load.trim(),
          restSeconds: Number(item.restSeconds),
        })),
      });
      const selectedStudent = students.find((student) => student.id === studentId);
      setNotice(`Versão publicada para ${selectedStudent?.full_name ?? 'o aluno'}. Código da versão: ${publication.version_id.slice(0, 8)}.`);
    } catch (publishError) {
      setError(errorMessage(publishError));
    } finally {
      setSaving(false);
    }
  }

  return (
    <SafeAreaView style={styles.page}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <PageTitle eyebrow="ÁREA DO PERSONAL" title="Montar treino" subtitle="A ficha publicada recebe uma versão única e fica vinculada ao aluno selecionado." />

        <View style={styles.card}>
          <Text style={styles.cardTitle}>1. Escolha o aluno</Text>
          <Field label="Buscar aluno ativo" value={studentQuery} onChangeText={setStudentQuery} placeholder="Nome ou e-mail" />
          {loading ? <ActivityIndicator color={colors.purple} /> : null}
          {!loading && students.length === 0 ? (
            <View style={styles.emptyNotice}>
              <Text style={styles.body}>Nenhum aluno aceitou um convite ainda. Envie um convite e volte quando o vínculo estiver ativo.</Text>
              <PrimaryButton label="Convidar aluno" onPress={() => router.push('/invite-student')} />
            </View>
          ) : null}
          {visibleStudents.slice(0, 8).map((student) => (
            <Pressable key={student.id} accessibilityRole="radio" accessibilityState={{ checked: student.id === studentId }} onPress={() => setStudentId(student.id)} style={[styles.choiceRow, studentId === student.id && styles.choiceSelected]}>
              <View style={styles.choiceDot}>{studentId === student.id ? <View style={styles.choiceDotFill} /> : null}</View>
              <View style={styles.mediaCopy}><Text style={styles.choiceTitle}>{student.full_name}</Text><Text style={styles.bodySmall}>{student.email ?? 'E-mail não informado'}</Text></View>
            </Pressable>
          ))}
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>2. Prescreva a rotina</Text>
          <Field label="Nome do treino" value={title} onChangeText={setTitle} placeholder="Ex.: Treino A" />
          <Field label="Orientação geral" value={notes} onChangeText={setNotes} placeholder="Notas para este treino" multiline />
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
            <Pressable key={exercise.id} accessibilityRole="button" onPress={() => addExercise(exercise)} style={styles.exerciseChoice}>
              <Text style={styles.choiceTitle}>{exercise.name}</Text>
              <Text style={styles.smallButtonText}>Adicionar</Text>
            </Pressable>
          ))}
          {!visibleExercises.length && !loading ? <Text style={styles.body}>Nenhum exercício salvo corresponde à busca.</Text> : null}
          </>}
        </View>

        {items.map((item, index) => (
          <View key={item.key} style={styles.card}>
            <View style={styles.itemHeader}>
              <Text style={styles.cardTitle}>{index + 1}. {item.exerciseName}</Text>
              <Pressable accessibilityRole="button" onPress={() => setItems((current) => current.filter((row) => row.key !== item.key))}><Text style={styles.removeText}>Remover</Text></Pressable>
            </View>
            {item.instructions ? <Text style={styles.body}>{item.instructions}</Text> : null}
            <View style={styles.inputGrid}>
              <Field label="Séries" value={item.sets} onChangeText={(value) => updateItem(item.key, { sets: value.replace(/\D/g, '').slice(0, 2) })} keyboardType="numeric" />
              <Field label="Repetições" value={item.reps} onChangeText={(value) => updateItem(item.key, { reps: value.slice(0, 60) })} placeholder="8–10" />
              <Field label="Carga" value={item.load} onChangeText={(value) => updateItem(item.key, { load: value.slice(0, 80) })} placeholder="Opcional" />
              <Field label="Descanso (s)" value={item.restSeconds} onChangeText={(value) => updateItem(item.key, { restSeconds: value.replace(/\D/g, '').slice(0, 4) })} keyboardType="numeric" />
            </View>
            <ExerciseDemonstration
              name={item.exerciseName}
              provider={item.mediaProvider}
              url={item.mediaUrl}
              videoId={item.mediaVideoId}
              expanded={item.showPreview}
              onToggle={() => setItems((current) => current.map((row) => ({
                ...row,
                showPreview: row.key === item.key && !row.showPreview,
              })))}
              unavailableMessage="Sem demonstração disponível. A rotina ainda pode ser publicada."
            />
          </View>
        ))}

        {items.length > 0 ? <PrimaryButton label={saving ? 'Publicando…' : 'Publicar versão do treino'} disabled={saving || Boolean(pendingCatalog) || !studentId} onPress={() => void publish()} /> : null}
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        {notice ? <Text accessibilityRole="status" style={styles.notice}>{notice}</Text> : null}
      </ScrollView>
    </SafeAreaView>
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
              {item.instructions ? <Text style={styles.body}>{item.instructions}</Text> : null}
              <ExerciseDemonstration
                name={item.exerciseName}
                provider={item.mediaProvider}
                url={item.mediaUrl}
                videoId={item.mediaVideoId}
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
      : nextRoutines[0]?.routineId ?? '');
    setExpandedItemId('');
    setError('');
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

  async function refresh() {
    setLoading(true);
    try {
      await reload();
    } catch (loadError) {
      setError(errorMessage(loadError));
    } finally {
      setLoading(false);
    }
  }

  const selectedRoutine = routines.find((routine) => routine.routineId === selectedRoutineId) ?? routines[0] ?? null;

  return (
    <SafeAreaView style={styles.page}>
      <ScrollView contentContainerStyle={styles.content}>
        <PageTitle eyebrow="SEU TREINO" title="Treinos publicados" subtitle="Aqui aparecem as versões atuais enviadas pela sua personal." />
        {isOffline ? <View style={styles.emptyNotice}><Text style={styles.body}>Acesso offline. Uma sessão salva neste aparelho pode ser retomada abaixo. Os dados do Supabase continuam fora do cache.</Text></View> : null}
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
  previewText: { color: colors.purpleDark, fontSize: 14, fontWeight: '700' },
  routineHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  publishedTag: { color: colors.success, fontSize: 10, fontWeight: '700', letterSpacing: 0.4 },
  studentExercise: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: spacing.md },
  exerciseIndex: { width: 28, height: 28, borderRadius: 14, backgroundColor: '#F1E9FA', alignItems: 'center', justifyContent: 'center' },
  exerciseIndexText: { color: colors.purpleDark, fontSize: 12, fontWeight: '700' },
  exerciseDetails: { flex: 1, gap: spacing.sm },
  refreshButton: { minHeight: 42, alignSelf: 'flex-start', justifyContent: 'center', borderRadius: radius.sm, paddingHorizontal: spacing.md, backgroundColor: '#F1E9FA' },
});
