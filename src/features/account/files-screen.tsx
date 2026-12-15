import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import * as Linking from 'expo-linking';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Platform, Text, View } from 'react-native';

import { useAuth } from '@/features/auth/auth-context';
import { createInviteRequestId, getCoachWorkspaceId } from '@/features/coach/student-service';
import { getSupabaseClient } from '@/lib/supabase';

import { AccountButton, AccountLoader, AccountMessage, AccountPage, AccountPanel, accountStyles } from './account-ui';
import { createPrivateFileUrl, uploadPrivateFile, type PrivateFileAsset, type PrivateFileUpload } from './private-files-service';

type Student = { id: string; full_name: string };
type WorkspaceFile = {
  id: string; workspace_id: string; student_id: string; uploaded_by: string;
  category: 'document' | 'assessment_attachment' | 'progress_photo';
  file_name: string; mime_type: string; byte_size: number; object_path: string;
  created_at: string; deleted_at: string | null; deletion_started_at: string | null; invoice_id: string | null; upload_status: 'pending' | 'ready';
  students?: { full_name: string } | { full_name: string }[] | null;
};

function messageFor(error: unknown) { return error instanceof Error ? error.message : 'Não foi possível concluir esta ação.'; }
function categoryLabel(category: WorkspaceFile['category']) {
  return category === 'document' ? 'Documento' : category === 'assessment_attachment' ? 'Anexo de avaliação' : 'Foto de progresso';
}

export function FilesScreen() {
  const { session, area } = useAuth();
  return <FilesContent key={`${area ?? 'public'}:${session?.user.id ?? 'signed-out'}`} userId={session?.user.id} isCoach={area === 'coach'} />;
}

function FilesContent({ userId, isCoach }: { userId?: string; isCoach: boolean }) {
  const [students, setStudents] = useState<Student[]>([]);
  const [selectedStudent, setSelectedStudent] = useState('');
  const [files, setFiles] = useState<WorkspaceFile[]>([]);
  const [canReadFiles, setCanReadFiles] = useState(false);
  const [canManageFiles, setCanManageFiles] = useState(false);
  const [canSelectStudents, setCanSelectStudents] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [pendingUpload, setPendingUpload] = useState<PrivateFileUpload | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState('');

  const reload = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client || !userId) throw new Error('Entre na sua conta para consultar arquivos.');
    if (isCoach) {
      const workspace = await getCoachWorkspaceId(client, userId);
      const [readPermission, managePermission, studentPermission] = await Promise.all([
        client.rpc('has_workspace_permission', { target_workspace: workspace, target_permission: 'files.read' }),
        client.rpc('has_workspace_permission', { target_workspace: workspace, target_permission: 'files.manage' }),
        client.rpc('has_workspace_permission', { target_workspace: workspace, target_permission: 'students.read' }),
      ]);
      if (readPermission.error) throw readPermission.error;
      if (managePermission.error) throw managePermission.error;
      if (studentPermission.error) throw studentPermission.error;
      const canRead = Boolean(readPermission.data || managePermission.data);
      const canManage = Boolean(managePermission.data);
      const canReadStudents = Boolean(studentPermission.data);
      setCanReadFiles(canRead);
      setCanManageFiles(canManage);
      setCanSelectStudents(canReadStudents);
      if (!canRead) { setStudents([]); setFiles([]); throw new Error('Seu papel não permite consultar arquivos desta consultoria.'); }
      const { data: studentRows, error: studentError } = canReadStudents
        ? await client.from('students').select('id,full_name').eq('workspace_id', workspace).eq('status', 'active').order('full_name')
        : { data: [] as Student[], error: null };
      if (studentError) throw studentError;
      setStudents((studentRows ?? []) as Student[]);
      setSelectedStudent((current) => studentRows?.some((student) => student.id === current) ? current : studentRows?.[0]?.id ?? '');
      const { data, error: fileError } = await client.from('workspace_files')
        .select('id,workspace_id,student_id,uploaded_by,category,file_name,mime_type,byte_size,object_path,created_at,deleted_at,deletion_started_at,invoice_id,upload_status,students(full_name)')
        .eq('workspace_id', workspace).eq('upload_status', 'ready').is('deleted_at', null).order('created_at', { ascending: false });
      if (fileError) throw fileError;
      setFiles((data ?? []) as unknown as WorkspaceFile[]);
    } else {
      setCanReadFiles(true);
      setCanManageFiles(false);
      const { data: student, error: studentError } = await client.from('students')
        .select('id,workspace_id').eq('profile_id', userId).eq('status', 'active').maybeSingle();
      if (studentError) throw studentError;
      if (!student) { setFiles([]); setError('Esta conta não tem um vínculo ativo de aluno.'); return; }
      setSelectedStudent(student.id);
      const { data, error: fileError } = await client.from('workspace_files')
        .select('id,workspace_id,student_id,uploaded_by,category,file_name,mime_type,byte_size,object_path,created_at,deleted_at,deletion_started_at,invoice_id,upload_status')
        .eq('student_id', student.id).eq('upload_status', 'ready').is('deleted_at', null).order('created_at', { ascending: false });
      if (fileError) throw fileError;
      setFiles((data ?? []) as WorkspaceFile[]);
    }
    setError('');
  }, [isCoach, userId]);

  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true);
    void reload().catch((loadError: unknown) => { if (active) setError(messageFor(loadError)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reload]));

  function prepareUpload(asset: PrivateFileAsset, category: WorkspaceFile['category']): PrivateFileUpload {
    if (!selectedStudent || (isCoach && !canSelectStudents)) throw new Error('Escolha um aluno com acesso de leitura de vínculos antes de enviar o arquivo.');
    if (!['application/pdf', 'image/jpeg', 'image/png'].includes(asset.mimeType)) throw new Error('Escolha um PDF, JPG ou PNG.');
    if (!asset.size || asset.size > 15728640) throw new Error('O arquivo precisa ter até 15 MB.');
    return { asset, category, studentId: selectedStudent, requestId: createInviteRequestId() };
  }

  async function sendUpload(upload: PrivateFileUpload) {
    const client = getSupabaseClient();
    if (!client || !userId) return;
    if (isCoach && (!canManageFiles || !canSelectStudents)) { setError('Sua permissão não libera o envio de arquivos ou a seleção de alunos.'); return; }
    setSaving(true); setError(''); setNotice('');
    try {
      await uploadPrivateFile(client, upload);
      setPendingUpload(null);
      setNotice('Arquivo enviado para o espaço privado da consultoria.');
      void reload().catch((loadError: unknown) => setError(`Arquivo enviado, mas a lista não atualizou. ${messageFor(loadError)}`));
    } catch (uploadError) { setError(messageFor(uploadError)); }
    finally { setSaving(false); }
  }

  async function pickDocument() {
    if (!selectedStudent) return;
    try {
      const selection = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/jpeg', 'image/png'], multiple: false, copyToCacheDirectory: true });
      if (selection.canceled || !selection.assets[0]) return;
      const asset = selection.assets[0];
      const file: PrivateFileAsset = {
        uri: asset.uri, name: asset.name,
        mimeType: asset.mimeType || (asset.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : ''),
        size: asset.size ?? 0, file: asset.file,
      };
      const category = isCoach ? 'document' : file.mimeType.startsWith('image/') ? 'progress_photo' : 'assessment_attachment';
      const upload = prepareUpload(file, category);
      setPendingUpload(upload);
      await sendUpload(upload);
    } catch (pickError) { setError(messageFor(pickError)); }
  }

  async function pickPhoto() {
    if (!selectedStudent) return;
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) { setError('Permita o acesso às Fotos para escolher uma imagem.'); return; }
      const selection = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9 });
      if (selection.canceled || !selection.assets[0]) return;
      const asset = selection.assets[0];
      const file: PrivateFileAsset = {
        uri: asset.uri,
        name: asset.fileName || `foto-${new Date().toISOString().slice(0, 10)}.${asset.mimeType === 'image/png' ? 'png' : 'jpg'}`,
        mimeType: asset.mimeType ?? 'image/jpeg',
        size: asset.fileSize ?? asset.file?.size ?? 0,
        file: asset.file,
      };
      const upload = prepareUpload(file, 'progress_photo');
      setPendingUpload(upload);
      await sendUpload(upload);
    } catch (pickError) { setError(messageFor(pickError)); }
  }

  async function openFile(file: WorkspaceFile) {
    const client = getSupabaseClient();
    if (!client) return;
    setSaving(true); setError('');
    try {
      const signedUrl = await createPrivateFileUrl(client, file.object_path);
      await Linking.openURL(signedUrl);
    } catch (openError) { setError(`${messageFor(openError)} Toque em Abrir arquivo novamente para solicitar um link novo.`); }
    finally { setSaving(false); }
  }

  async function deleteFile(file: WorkspaceFile) {
    const client = getSupabaseClient();
    if (!client) return;
    if (isCoach && !canManageFiles) { setError('Sua permissão não libera a remoção de arquivos.'); return; }
    setSaving(true); setError(''); setNotice('');
    try {
      const { data, error: sessionError } = await client.auth.getSession();
      if (sessionError || !data.session) throw new Error('Entre novamente para remover o arquivo.');
      setPendingDeleteId('');
      const origin = Platform.OS === 'web' ? '' : process.env.EXPO_PUBLIC_APP_URL || 'https://samera-braga-treinos.vercel.app';
      const response = await fetch(`${origin}/api/files/remove`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${data.session.access_token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileId: file.id }),
      });
      if (response.status === 401) throw new Error('Entre novamente para remover o arquivo.');
      if (response.status === 403) throw new Error('Sua conta não pode remover este arquivo.');
      if (!response.ok) throw new Error('Não foi possível concluir a remoção. Tente novamente.');
      setFiles((current) => current.filter((item) => item.id !== file.id));
      setNotice('Arquivo removido e registro atualizado.');
      void reload().catch((loadError: unknown) => setError(`Arquivo removido, mas a lista não atualizou. ${messageFor(loadError)}`));
    } catch (deleteError) { setError(messageFor(deleteError)); }
    finally { setSaving(false); }
  }

  function retryList() {
    setLoading(true); setError('');
    void reload().catch((loadError: unknown) => setError(messageFor(loadError))).finally(() => setLoading(false));
  }

  return <AccountPage title="Arquivos" subtitle="Documentos e imagens ficam em armazenamento privado com acesso por vínculo.">
    {loading ? <AccountLoader label="Carregando arquivos…" /> : null}
    <AccountMessage kind="error">{error}</AccountMessage><AccountMessage kind="success">{notice}</AccountMessage>
    {error && !loading ? <AccountButton label="Atualizar lista" secondary disabled={saving} onPress={retryList} /> : null}
    <AccountPanel title={isCoach ? 'Selecionar aluno' : 'Meus arquivos'}>
      {isCoach && !canSelectStudents ? <Text style={accountStyles.muted}>A leitura de alunos é necessária para escolher um vínculo de envio.</Text> : null}
      {isCoach && canSelectStudents && students.length === 0 ? <Text style={accountStyles.muted}>Não há alunos ativos para vincular um arquivo.</Text> : null}
      {isCoach ? <View style={styles.studentList}>{students.map((student) => <AccountButton key={student.id} label={`${selectedStudent === student.id ? 'Selecionado · ' : ''}${student.full_name}`} secondary disabled={saving} onPress={() => { setSelectedStudent(student.id); setPendingUpload(null); }} />)}</View> : null}
      {selectedStudent && (!isCoach || canManageFiles) ? <>
        {pendingUpload ? <AccountButton label={saving ? 'Enviando…' : 'Tentar envio novamente'} secondary disabled={saving} onPress={() => void sendUpload(pendingUpload)} /> : <>
          <AccountButton label={saving ? 'Aguarde…' : 'Selecionar PDF ou imagem'} disabled={saving} onPress={() => void pickDocument()} />
          <AccountButton label={saving ? 'Aguarde…' : 'Escolher foto'} secondary disabled={saving} onPress={() => void pickPhoto()} />
        </>}
      </> : null}
      {isCoach && canReadFiles && !canManageFiles ? <Text style={accountStyles.muted}>Seu papel permite consultar arquivos, mas não enviar ou remover.</Text> : null}
      {isCoach && canManageFiles && !canSelectStudents ? <Text style={accountStyles.muted}>Sua função permite consultar arquivos; a leitura de alunos é necessária para escolher um vínculo antes do envio.</Text> : null}
      <Text style={accountStyles.muted}>Aceitos: PDF, JPG e PNG até 15 MB. Cada link é criado sob demanda e expira após um minuto.</Text>
    </AccountPanel>
    <AccountPanel title="Arquivos disponíveis">
      {!canReadFiles && isCoach ? <Text style={accountStyles.muted}>Seu papel não permite consultar arquivos.</Text> : files.length === 0 ? <Text style={accountStyles.muted}>Nenhum arquivo está disponível para esta conta.</Text> : files.map((file) => {
        const student = Array.isArray(file.students) ? file.students[0] : file.students;
        return <View key={file.id} style={styles.fileRow}>
          <Text style={accountStyles.strong}>{file.file_name}</Text>
          <Text style={accountStyles.muted}>{file.invoice_id ? 'Comprovante de fatura' : categoryLabel(file.category)}{student?.full_name ? ` · ${student.full_name}` : ''} · {Math.ceil(file.byte_size / 1024)} KB</Text>
          <Text style={accountStyles.muted}>Enviado em {new Date(file.created_at).toLocaleDateString('pt-BR')}</Text>
          {file.deletion_started_at ? <Text style={accountStyles.muted}>Remoção pendente. Retome a operação para concluir.</Text> : null}
          <View style={styles.actions}>
            {!file.deletion_started_at ? <AccountButton label="Abrir ou salvar arquivo" secondary disabled={saving} onPress={() => void openFile(file)} /> : null}
            {isCoach ? canManageFiles ? pendingDeleteId === file.id ? <View style={styles.confirmBox}>
              <Text style={accountStyles.body}>O objeto será removido do armazenamento. Confirme para continuar.</Text>
              <View style={styles.actions}><AccountButton label="Voltar" secondary disabled={saving} onPress={() => setPendingDeleteId('')} /><AccountButton label={saving ? 'Removendo…' : file.deletion_started_at ? 'Retomar remoção' : 'Confirmar remoção'} disabled={saving} onPress={() => void deleteFile(file)} /></View>
            </View> : <AccountButton label={file.deletion_started_at ? 'Retomar remoção' : 'Remover'} secondary disabled={saving} onPress={() => file.deletion_started_at ? void deleteFile(file) : setPendingDeleteId(file.id)} /> : null : file.uploaded_by === userId ? pendingDeleteId === file.id ? <View style={styles.confirmBox}>
              <Text style={accountStyles.body}>O objeto será removido do armazenamento. Confirme para continuar.</Text>
              <View style={styles.actions}><AccountButton label="Voltar" secondary disabled={saving} onPress={() => setPendingDeleteId('')} /><AccountButton label={saving ? 'Removendo…' : 'Confirmar remoção'} disabled={saving} onPress={() => void deleteFile(file)} /></View>
            </View> : <AccountButton label={file.deletion_started_at ? 'Retomar remoção' : 'Remover'} secondary disabled={saving} onPress={() => file.deletion_started_at ? void deleteFile(file) : setPendingDeleteId(file.id)} /> : null}
          </View>
        </View>;
      })}
    </AccountPanel>
    <AccountButton label="Privacidade e conta" secondary onPress={() => router.push('/privacy')} />
  </AccountPage>;
}

const styles = {
  studentList: { gap: 8, flexDirection: 'row' as const, flexWrap: 'wrap' as const },
  fileRow: { gap: 6, borderTopWidth: 1, borderTopColor: '#E8E6EA', paddingTop: 12 },
  actions: { gap: 8, flexDirection: 'row' as const, flexWrap: 'wrap' as const },
  confirmBox: { gap: 8, padding: 12, backgroundColor: '#F5EFFB', borderWidth: 1, borderColor: '#D9C8E9', borderRadius: 12 },
};
