import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { useAuth } from '@/features/auth/auth-context';
import { createInviteRequestId, getCoachWorkspaceId } from '@/features/coach/student-service';
import { getSupabaseClient } from '@/lib/supabase';

import { AccountButton, AccountLoader, AccountMessage, AccountPage, AccountPanel, accountStyles } from './account-ui';
import { createPrivateFileUrl, uploadPrivateFile, type PrivateFileAsset, type PrivateFileUpload } from './private-files-service';

const bucket = 'private-student-files';
type Student = { id: string; full_name: string };
type WorkspaceFile = {
  id: string; workspace_id: string; student_id: string; uploaded_by: string;
  category: 'document' | 'assessment_attachment' | 'progress_photo';
  file_name: string; mime_type: string; byte_size: number; object_path: string;
  created_at: string; deleted_at: string | null; invoice_id: string | null; upload_status: 'pending' | 'ready';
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
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [pendingUpload, setPendingUpload] = useState<PrivateFileUpload | null>(null);

  const reload = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client || !userId) throw new Error('Entre na sua conta para consultar arquivos.');
    if (isCoach) {
      const workspace = await getCoachWorkspaceId(client, userId);
      const [readPermission, managePermission] = await Promise.all([
        client.rpc('has_workspace_permission', { target_workspace: workspace, target_permission: 'files.read' }),
        client.rpc('has_workspace_permission', { target_workspace: workspace, target_permission: 'files.manage' }),
      ]);
      if (readPermission.error) throw readPermission.error;
      if (managePermission.error) throw managePermission.error;
      const canRead = Boolean(readPermission.data || managePermission.data);
      const canManage = Boolean(managePermission.data);
      setCanReadFiles(canRead);
      setCanManageFiles(canManage);
      if (!canRead) { setStudents([]); setFiles([]); throw new Error('Seu papel não permite consultar arquivos desta consultoria.'); }
      const { data: studentRows, error: studentError } = await client.from('students')
        .select('id,full_name').eq('workspace_id', workspace).eq('status', 'active').order('full_name');
      if (studentError) throw studentError;
      setStudents((studentRows ?? []) as Student[]);
      if (!selectedStudent && studentRows?.[0]) setSelectedStudent(studentRows[0].id);
      const { data, error: fileError } = await client.from('workspace_files')
        .select('id,workspace_id,student_id,uploaded_by,category,file_name,mime_type,byte_size,object_path,created_at,deleted_at,invoice_id,upload_status,students(full_name)')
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
        .select('id,workspace_id,student_id,uploaded_by,category,file_name,mime_type,byte_size,object_path,created_at,deleted_at,invoice_id,upload_status')
        .eq('student_id', student.id).eq('upload_status', 'ready').is('deleted_at', null).order('created_at', { ascending: false });
      if (fileError) throw fileError;
      setFiles((data ?? []) as WorkspaceFile[]);
    }
    setError('');
  }, [isCoach, selectedStudent, userId]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void reload().catch((loadError: unknown) => { if (active) setError(messageFor(loadError)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reload]);

  function prepareUpload(asset: PrivateFileAsset, category: WorkspaceFile['category']): PrivateFileUpload {
    if (!selectedStudent) throw new Error('Escolha o vínculo do aluno antes de enviar o arquivo.');
    if (!['application/pdf', 'image/jpeg', 'image/png'].includes(asset.mimeType)) throw new Error('Escolha um PDF, JPG ou PNG.');
    if (!asset.size || asset.size > 15728640) throw new Error('O arquivo precisa ter até 15 MB.');
    return { asset, category, studentId: selectedStudent, requestId: createInviteRequestId() };
  }

  async function sendUpload(upload: PrivateFileUpload) {
    const client = getSupabaseClient();
    if (!client || !userId) return;
    if (isCoach && !canManageFiles) { setError('Sua permissão não libera o envio de arquivos.'); return; }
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
      const { error: removeError } = await client.storage.from(bucket).remove([file.object_path]);
      if (removeError) throw removeError;
      const { error: metadataError } = await client.rpc('mark_workspace_file_deleted', { target_file: file.id });
      if (metadataError) throw metadataError;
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
      {isCoach && students.length === 0 ? <Text style={accountStyles.muted}>Não há alunos ativos para vincular um arquivo.</Text> : null}
      {isCoach ? <View style={styles.studentList}>{students.map((student) => <AccountButton key={student.id} label={`${selectedStudent === student.id ? 'Selecionado · ' : ''}${student.full_name}`} secondary disabled={saving} onPress={() => { setSelectedStudent(student.id); setPendingUpload(null); }} />)}</View> : null}
      {selectedStudent && (!isCoach || canManageFiles) ? <>
        {pendingUpload ? <AccountButton label={saving ? 'Enviando…' : 'Tentar envio novamente'} secondary disabled={saving} onPress={() => void sendUpload(pendingUpload)} /> : <>
          <AccountButton label={saving ? 'Aguarde…' : 'Selecionar PDF ou imagem'} disabled={saving} onPress={() => void pickDocument()} />
          {!isCoach ? <AccountButton label={saving ? 'Aguarde…' : 'Escolher foto'} secondary disabled={saving} onPress={() => void pickPhoto()} /> : null}
        </>}
      </> : null}
      {isCoach && canReadFiles && !canManageFiles ? <Text style={accountStyles.muted}>Seu papel permite consultar arquivos, mas não enviar ou remover.</Text> : null}
      <Text style={accountStyles.muted}>Aceitos: PDF, JPG e PNG até 15 MB. Cada link é criado sob demanda e expira após um minuto.</Text>
    </AccountPanel>
    <AccountPanel title="Arquivos disponíveis">
      {!canReadFiles && isCoach ? <Text style={accountStyles.muted}>Seu papel não permite consultar arquivos.</Text> : files.length === 0 ? <Text style={accountStyles.muted}>Nenhum arquivo está disponível para esta conta.</Text> : files.map((file) => {
        const student = Array.isArray(file.students) ? file.students[0] : file.students;
        return <View key={file.id} style={styles.fileRow}>
          <Text style={accountStyles.strong}>{file.file_name}</Text>
          <Text style={accountStyles.muted}>{file.invoice_id ? 'Comprovante de fatura' : categoryLabel(file.category)}{student?.full_name ? ` · ${student.full_name}` : ''} · {Math.ceil(file.byte_size / 1024)} KB</Text>
          <Text style={accountStyles.muted}>Enviado em {new Date(file.created_at).toLocaleDateString('pt-BR')}</Text>
          <View style={styles.actions}>
            <AccountButton label="Abrir ou salvar arquivo" secondary disabled={saving} onPress={() => void openFile(file)} />
            {isCoach ? canManageFiles ? <AccountButton label="Remover" secondary disabled={saving} onPress={() => void deleteFile(file)} /> : null : file.uploaded_by === userId ? <AccountButton label="Remover" secondary disabled={saving} onPress={() => void deleteFile(file)} /> : null}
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
};
