import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';

import { useAuth } from '@/features/auth/auth-context';
import { getCoachWorkspaceId } from '@/features/coach/student-service';
import { getSupabaseClient } from '@/lib/supabase';
import { normalizeAssessmentTemplateName, prepareAssessmentFields, type AssessmentDraftField, type AssessmentField } from './assessment-fields';

import { AccountButton, AccountField, AccountLoader, AccountMessage, AccountPage, AccountPanel, accountStyles } from './account-ui';

type Template = { id: string; workspace_id: string; name: string; version: number; fields: AssessmentField[]; active: boolean };
type RecordRow = {
  id: string; workspace_id: string; student_id: string; template_id: string; template_name: string; template_version: number;
  fields_snapshot: AssessmentField[]; answers: Record<string, string>; status: 'requested' | 'submitted' | 'reviewed' | 'cancelled';
  result_note: string | null; created_at: string; students?: { full_name: string } | { full_name: string }[] | null;
};
type Student = { id: string; full_name: string };

function messageFor(error: unknown) { return error instanceof Error ? error.message : 'Não foi possível atualizar as avaliações.'; }

export function AssessmentsScreen() {
  const { session, area } = useAuth();
  const isCoach = area === 'coach';
  return <AssessmentContent key={`${area ?? 'public'}:${session?.user.id ?? 'signed-out'}`} isCoach={isCoach} />;
}

function AssessmentContent({ isCoach }: { isCoach: boolean }) {
  const { session } = useAuth();
  const [workspaceId, setWorkspaceId] = useState('');
  const [students, setStudents] = useState<Student[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [records, setRecords] = useState<RecordRow[]>([]);
  const [canReadAssessments, setCanReadAssessments] = useState(false);
  const [canManageAssessments, setCanManageAssessments] = useState(false);
  const [canSelectStudents, setCanSelectStudents] = useState(false);
  const [templateName, setTemplateName] = useState('Avaliação inicial');
  const [draftFields, setDraftFields] = useState<AssessmentDraftField[]>([
    { id: 'weight', label: 'Peso (kg)', required: false },
    { id: 'measurements', label: 'Medidas e observações', required: true },
  ]);
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | RecordRow['status']>('all');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const reload = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client || !session?.user.id) throw new Error('Entre na sua conta para consultar avaliações.');
    if (isCoach) {
      const workspace = await getCoachWorkspaceId(client, session.user.id);
      const [readPermission, managePermission, studentPermission] = await Promise.all([
        client.rpc('has_workspace_permission', { target_workspace: workspace, target_permission: 'assessments.read' }),
        client.rpc('has_workspace_permission', { target_workspace: workspace, target_permission: 'assessments.manage' }),
        client.rpc('has_workspace_permission', { target_workspace: workspace, target_permission: 'students.read' }),
      ]);
      if (readPermission.error) throw readPermission.error;
      if (managePermission.error) throw managePermission.error;
      if (studentPermission.error) throw studentPermission.error;
      const canRead = Boolean(readPermission.data || managePermission.data);
      const canManage = Boolean(managePermission.data);
      const canReadStudents = Boolean(studentPermission.data);
      setCanReadAssessments(canRead);
      setCanManageAssessments(canManage);
      setCanSelectStudents(canReadStudents);
      if (!canRead) {
        setStudents([]); setTemplates([]); setRecords([]); setWorkspaceId('');
        throw new Error('Seu papel não permite consultar avaliações desta consultoria.');
      }
      const [studentRows, templateRows, assessmentRows] = await Promise.all([
        canReadStudents
          ? client.from('students').select('id,full_name').eq('workspace_id', workspace).eq('status', 'active').order('full_name')
          : Promise.resolve({ data: [] as Student[], error: null }),
        client.from('assessment_templates').select('id,workspace_id,name,version,fields,active').eq('workspace_id', workspace).eq('active', true).order('version', { ascending: false }),
        client.from('student_assessments').select('id,workspace_id,student_id,template_id,template_name,template_version,fields_snapshot,answers,status,result_note,created_at,students(full_name)').eq('workspace_id', workspace).order('created_at', { ascending: false }),
      ]);
      if (studentRows.error) throw studentRows.error;
      if (templateRows.error) throw templateRows.error;
      if (assessmentRows.error) throw assessmentRows.error;
      setWorkspaceId(workspace);
      setStudents((studentRows.data ?? []) as Student[]);
      setTemplates((templateRows.data ?? []) as unknown as Template[]);
      const nextRecords = (assessmentRows.data ?? []) as unknown as RecordRow[];
      setRecords(nextRecords);
      setSelectedTemplateId((current) => templateRows.data?.some((template) => template.id === current) ? current : templateRows.data?.[0]?.id ?? '');
      setError('');
      return nextRecords;
    } else {
      const { data, error: listError } = await client.from('student_assessments')
        .select('id,workspace_id,student_id,template_id,template_name,template_version,fields_snapshot,answers,status,result_note,created_at')
        .order('created_at', { ascending: false });
      if (listError) throw listError;
      const nextRecords = (data ?? []) as unknown as RecordRow[];
      setRecords(nextRecords);
      setError('');
      return nextRecords;
    }
  }, [isCoach, session?.user.id]);

  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true);
    void reload().catch((loadError: unknown) => { if (active) setError(messageFor(loadError)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reload]));

  async function publishTemplate() {
    const client = getSupabaseClient();
    if (!client || !canManageAssessments) return;
    setSaving(true); setError(''); setNotice('');
    try {
      const name = normalizeAssessmentTemplateName(templateName);
      const fields = prepareAssessmentFields(draftFields);
      const { data, error: publishError } = await client.rpc('publish_assessment_template', {
        target_workspace: workspaceId,
        template_name: name,
        target_fields: fields,
      });
      if (publishError) throw publishError;
      const published = (Array.isArray(data) ? data[0] : data) as Template | null;
      if (published?.id) setTemplates((current) => [published, ...current.filter((item) => item.id !== published.id)]);
      setNotice('Nova versão do modelo publicada. Avaliações já enviadas preservam a versão anterior.');
      void reload().catch((loadError: unknown) => setError(`Modelo publicado, mas a lista não atualizou. ${messageFor(loadError)}`));
    } catch (publishError) { setError(messageFor(publishError)); }
    finally { setSaving(false); }
  }

  async function requestAssessment(student: Student) {
    const client = getSupabaseClient();
    const template = templates.find((item) => item.id === selectedTemplateId);
    if (!client || !template || !canManageAssessments) return;
    setSaving(true); setError(''); setNotice('');
    try {
      const { data, error: requestError } = await client.rpc('request_student_assessment', { target_student: student.id, target_template: template.id });
      if (requestError) throw requestError;
      const requested = (Array.isArray(data) ? data[0] : data) as RecordRow | null;
      if (requested?.id) setRecords((current) => [requested, ...current.filter((item) => item.id !== requested.id)]);
      setNotice(`Solicitação enviada para ${student.full_name}.`);
      void reload().catch((loadError: unknown) => setError(`Solicitação enviada, mas a lista não atualizou. ${messageFor(loadError)}`));
    } catch (requestError) { setError(messageFor(requestError)); }
    finally { setSaving(false); }
  }

  async function submitAnswers(record: RecordRow, answers: Record<string, string>) {
    const client = getSupabaseClient();
    if (!client) return;
    const missing = record.fields_snapshot.find((field) => field.required && !(answers[field.key] ?? '').trim());
    if (missing) { setError(`Preencha o campo obrigatório: ${missing.label}.`); return; }
    setSaving(true); setError(''); setNotice('');
    try {
      const { error: submitError } = await client.rpc('submit_student_assessment', { target_assessment: record.id, target_answers: answers });
      if (submitError) throw submitError;
      setNotice('Respostas enviadas para a consultoria.');
      setRecords((current) => current.map((item) => item.id === record.id ? { ...item, status: 'submitted', answers } : item));
      void reload().catch((loadError: unknown) => setError(`Respostas enviadas, mas a lista não atualizou. ${messageFor(loadError)}`));
    } catch (submitError) { setError(messageFor(submitError)); }
    finally { setSaving(false); }
  }

  async function review(record: RecordRow, note: string) {
    const client = getSupabaseClient();
    if (!client || !canManageAssessments) return;
    setSaving(true); setError(''); setNotice('');
    try {
      const { error: reviewError } = await client.rpc('review_student_assessment', { target_assessment: record.id, review_note: note });
      if (reviewError) throw reviewError;
      setRecords((current) => current.map((item) => item.id === record.id ? { ...item, status: 'reviewed', result_note: note.trim() } : item));
      setNotice('Avaliação revisada. O resultado já está visível para o aluno.');
      void reload().catch((loadError: unknown) => setError(`Avaliação revisada, mas a lista não atualizou. ${messageFor(loadError)}`));
    } catch (reviewError) { setError(messageFor(reviewError)); }
    finally { setSaving(false); }
  }

  function retryReload() {
    setLoading(true); setError('');
    void reload().catch((loadError: unknown) => setError(messageFor(loadError))).finally(() => setLoading(false));
  }

  const normalizedSearch = search.trim().toLocaleLowerCase('pt-BR');
  const filteredRecords = records.filter((record) => {
    if (statusFilter !== 'all' && record.status !== statusFilter) return false;
    const student = Array.isArray(record.students) ? record.students[0] : record.students;
    const corpus = [student?.full_name, record.template_name, ...Object.values(record.answers ?? {})].join(' ').toLocaleLowerCase('pt-BR');
    return corpus.includes(normalizedSearch);
  });

  return <AccountPage title="Avaliações" subtitle={isCoach ? 'Solicite avaliações e revise respostas com modelos versionados.' : 'Responda as solicitações da consultoria e consulte os resultados revisados.'}>
    {loading ? <AccountLoader label="Carregando avaliações…" /> : null}
    <AccountMessage kind="error">{error}</AccountMessage><AccountMessage kind="success">{notice}</AccountMessage>
    {error && !loading ? <AccountButton label="Tentar carregar novamente" secondary disabled={saving} onPress={retryReload} /> : null}
    {isCoach ? <>
      {canReadAssessments ? <AccountPanel title="Modelos de avaliação">
        {templates.length === 0 ? <Text style={accountStyles.muted}>Ainda não há um modelo publicado.</Text> : templates.map((template) => <AccountButton key={template.id} label={`${selectedTemplateId === template.id ? 'Selecionado · ' : ''}${template.name} · v${template.version}`} secondary disabled={!canManageAssessments || saving} onPress={() => setSelectedTemplateId(template.id)} />)}
        <Text style={accountStyles.muted}>As versões publicadas preservam as perguntas já enviadas. Respostas ficam privadas para o aluno e a equipe autorizada.</Text>
        {canManageAssessments ? <>
          <Text style={accountStyles.strong}>{templates.length ? 'Publicar nova versão' : 'Criar o primeiro modelo'}</Text>
          <AccountField label="Nome do modelo" value={templateName} onChangeText={setTemplateName} maxLength={120} placeholder="Ex.: Avaliação inicial" />
          {draftFields.map((field, index) => <View key={field.id} style={styles.fieldRow}>
            <AccountField label={`Pergunta ${index + 1}`} value={field.label} onChangeText={(label) => setDraftFields((current) => current.map((item) => item.id === field.id ? { ...item, label } : item))} maxLength={100} placeholder="Descreva o campo" />
            <View style={styles.fieldActions}>
              <AccountButton label={field.required ? 'Obrigatória' : 'Opcional'} secondary disabled={saving} onPress={() => setDraftFields((current) => current.map((item) => item.id === field.id ? { ...item, required: !item.required } : item))} />
              <AccountButton label="Remover pergunta" secondary disabled={saving || draftFields.length <= 1} onPress={() => setDraftFields((current) => current.filter((item) => item.id !== field.id))} />
            </View>
          </View>)}
          <AccountButton label="Adicionar pergunta" secondary disabled={saving || draftFields.length >= 12} onPress={() => setDraftFields((current) => [...current, { id: `field-${Date.now()}-${current.length}`, label: '', required: false }])} />
          <AccountButton label={saving ? 'Publicando…' : templates.length ? 'Publicar modelo como nova versão' : 'Publicar modelo'} disabled={saving} onPress={() => void publishTemplate()} />
        </> : <Text style={accountStyles.muted}>Seu papel permite consultar modelos e respostas, sem publicar versões.</Text>}
      </AccountPanel> : <AccountMessage kind="muted">Seu papel não permite consultar avaliações desta consultoria.</AccountMessage>}
      {canManageAssessments ? <AccountPanel title="Solicitar ao aluno">
        {!templates.some((item) => item.id === selectedTemplateId) ? <Text style={accountStyles.muted}>Selecione ou publique um modelo para liberar as solicitações.</Text> : !canSelectStudents ? <Text style={accountStyles.muted}>Seu papel não permite consultar a lista de alunos, necessária para criar solicitações.</Text> : students.length === 0 ? <Text style={accountStyles.muted}>Não há alunos ativos vinculados.</Text> : students.map((student) => <View key={student.id} style={styles.row}>
          <Text style={accountStyles.strong}>{student.full_name}</Text>
          <Text style={accountStyles.muted}>Modelo: {templates.find((item) => item.id === selectedTemplateId)?.name}</Text>
          <AccountButton label="Enviar avaliação" secondary disabled={saving} onPress={() => void requestAssessment(student)} />
        </View>)}
      </AccountPanel> : null}
      <AccountPanel title="Respostas recebidas">
        {canReadAssessments && records.length > 0 ? <>
          <AccountField label="Buscar aluno, modelo ou resposta" value={search} onChangeText={setSearch} placeholder="Digite para filtrar" />
          <View style={styles.fieldActions}>{(['all', 'requested', 'submitted', 'reviewed', 'cancelled'] as const).map((status) => <AccountButton key={status} label={`${statusFilter === status ? '● ' : ''}${status === 'all' ? 'Todas' : statusLabel(status)}`} secondary disabled={saving} onPress={() => setStatusFilter(status)} />)}</View>
        </> : null}
        {!canReadAssessments ? <Text style={accountStyles.muted}>Sem permissão para consultar respostas.</Text> : records.length === 0 ? <Text style={accountStyles.muted}>Nenhuma avaliação foi solicitada.</Text> : filteredRecords.length === 0 ? <Text style={accountStyles.muted}>Nenhuma avaliação corresponde à busca e ao estado selecionados.</Text> : filteredRecords.map((record) => <CoachRecord key={`${record.id}:${record.status}:${record.result_note ?? ''}`} record={record} saving={saving} onReview={review} canReview={canManageAssessments} />)}
      </AccountPanel>
    </> : <AccountPanel title="Minhas solicitações">
      {records.length === 0 ? <Text style={accountStyles.muted}>Sua consultoria ainda não enviou uma avaliação.</Text> : records.map((record) => <StudentRecord key={`${record.id}:${record.status}:${JSON.stringify(record.answers)}`} record={record} saving={saving} onSubmit={submitAnswers} />)}
    </AccountPanel>}
    <AccountButton label="Ajuda e privacidade" secondary onPress={() => router.push('/help')} />
  </AccountPage>;
}

function statusLabel(status: RecordRow['status']) {
  return status === 'requested' ? 'Aguardando resposta' : status === 'submitted' ? 'Aguardando revisão' : status === 'reviewed' ? 'Revisada' : 'Cancelada';
}

function CoachRecord({ record, saving, onReview, canReview }: { record: RecordRow; saving: boolean; onReview: (record: RecordRow, note: string) => Promise<void>; canReview: boolean }) {
  const student = Array.isArray(record.students) ? record.students[0] : record.students;
  const [note, setNote] = useState(record.result_note ?? '');
  const [confirmReview, setConfirmReview] = useState(false);
  return <View style={styles.row}>
    <Text style={accountStyles.strong}>{student?.full_name ?? 'Aluno'} · {record.template_name} v{record.template_version}</Text>
    <Text style={accountStyles.muted}>{statusLabel(record.status)} · {new Date(record.created_at).toLocaleDateString('pt-BR')}</Text>
    {record.status !== 'requested' ? record.fields_snapshot.map((field) => <Text key={field.key} style={accountStyles.body}>{field.label}: {record.answers[field.key] || '—'}</Text>) : null}
    {record.status === 'submitted' && canReview ? <>
      <AccountField label="Resultado e orientação" value={note} onChangeText={setNote} multiline maxLength={2000} placeholder="Registre uma devolutiva objetiva para o aluno" />
      {confirmReview ? <View style={styles.confirmBox}>
        <Text style={accountStyles.body}>Este parecer ficará visível para {student?.full_name ?? 'o aluno'} após a publicação.</Text>
        <View style={styles.fieldActions}><AccountButton label="Continuar editando" secondary disabled={saving} onPress={() => setConfirmReview(false)} /><AccountButton label={saving ? 'Publicando…' : 'Confirmar e publicar'} disabled={saving || !note.trim()} onPress={() => void onReview(record, note)} /></View>
      </View> : <AccountButton label="Revisar e publicar" disabled={saving || !note.trim()} onPress={() => setConfirmReview(true)} />}
    </> : null}
    {record.status === 'reviewed' && record.result_note ? <Text style={accountStyles.body}>{record.result_note}</Text> : null}
  </View>;
}

function StudentRecord({ record, saving, onSubmit }: { record: RecordRow; saving: boolean; onSubmit: (record: RecordRow, answers: Record<string, string>) => Promise<void> }) {
  const [answers, setAnswers] = useState<Record<string, string>>(record.answers ?? {});
  return <View style={styles.row}>
    <Text style={accountStyles.strong}>{record.template_name} · versão {record.template_version}</Text>
    <Text style={accountStyles.muted}>{statusLabel(record.status)} · {new Date(record.created_at).toLocaleDateString('pt-BR')}</Text>
    {record.status === 'requested' ? <>
      {record.fields_snapshot.map((field) => <AccountField key={field.key} label={`${field.label}${field.required ? ' *' : ''}`} value={answers[field.key] ?? ''} onChangeText={(value) => setAnswers((current) => ({ ...current, [field.key]: value }))} keyboardType={field.key === 'weight_kg' ? 'decimal-pad' : 'default'} multiline={field.key !== 'weight_kg'} />)}
      <AccountButton label="Enviar respostas" disabled={saving} onPress={() => void onSubmit(record, answers)} />
    </> : null}
    {record.status === 'reviewed' ? <>
      {record.fields_snapshot.map((field) => <Text key={field.key} style={accountStyles.body}>{field.label}: {record.answers[field.key] || '—'}</Text>)}
      <Text style={accountStyles.strong}>Resultado da consultoria</Text><Text style={accountStyles.body}>{record.result_note}</Text>
    </> : null}
  </View>;
}

const styles = {
  row: { gap: 10, borderTopWidth: 1, borderTopColor: '#E8E6EA', paddingTop: 12 },
  fieldRow: { gap: 6, borderTopWidth: 1, borderTopColor: '#E8E6EA', paddingTop: 10 },
  fieldActions: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: 8 },
  confirmBox: { gap: 8, padding: 12, backgroundColor: '#F5EFFB', borderWidth: 1, borderColor: '#D9C8E9', borderRadius: 12 },
};
