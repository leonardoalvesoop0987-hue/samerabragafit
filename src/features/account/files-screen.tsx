import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { useAuth } from '@/features/auth/auth-context';
import { getCoachWorkspaceId } from '@/features/coach/student-service';
import { getSupabaseClient } from '@/lib/supabase';

import { AccountButton, AccountLoader, AccountMessage, AccountPage, AccountPanel, accountStyles } from './account-ui';

const bucket = 'private-student-files';
type Student = { id: string; full_name: string };
type WorkspaceFile = {
  id: string; workspace_id: string; student_id: string; uploaded_by: string;
  category: 'document' | 'assessment_attachment' | 'progress_photo';
  file_name: string; mime_type: string; byte_size: number; object_path: string;
  created_at: string; deleted_at: string | null;
  students?: { full_name: string } | { full_name: string }[] | null;
};

function messageFor(error: unknown) { return error instanceof Error ? error.message : 'Não foi possível abrir este arquivo.'; }
function categoryLabel(category: WorkspaceFile['category']) {
  return category === 'document' ? 'Documento' : category === 'assessment_attachment' ? 'Anexo de avaliação' : 'Foto de progresso';
}

export function FilesScreen() {
  const { session, area } = useAuth();
  const isCoach = area === 'coach';
  const [students, setStudents] = useState<Student[]>([]);
  const [selectedStudent, setSelectedStudent] = useState('');
  const [files, setFiles] = useState<WorkspaceFile[]>([]);
  const [canReadFiles, setCanReadFiles] = useState(false);
  const [canManageFiles, setCanManageFiles] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const reload = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client || !session?.user.id) throw new Error('Entre na sua conta para consultar arquivos.');
    if (isCoach) {
      const workspace = await getCoachWorkspaceId(client, session.user.id);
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
        .select('id,workspace_id,student_id,uploaded_by,category,file_name,mime_type,byte_size,object_path,created_at,deleted_at,students(full_name)')
        .eq('workspace_id', workspace).is('deleted_at', null).order('created_at', { ascending: false });
      if (fileError) throw fileError;
      setFiles((data ?? []) as unknown as WorkspaceFile[]);
    } else {
      setCanReadFiles(true);
      setCanManageFiles(false);
      const { data: student, error: studentError } = await client.from('students')
        .select('id,workspace_id').eq('profile_id', session.user.id).eq('status', 'active').maybeSingle();
      if (studentError) throw studentError;
      if (!student) { setFiles([]); return; }
      setSelectedStudent(student.id);
      const { data, error: fileError } = await client.from('workspace_files')
        .select('id,workspace_id,student_id,uploaded_by,category,file_name,mime_type,byte_size,object_path,created_at,deleted_at')
        .eq('student_id', student.id).is('deleted_at', null).order('created_at', { ascending: false });
      if (fileError) throw fileError;
      setFiles((data ?? []) as WorkspaceFile[]);
    }
    setError('');
  }, [isCoach, selectedStudent, session?.user.id]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void reload().catch((loadError: unknown) => { if (active) setError(messageFor(loadError)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reload]);

  async function upload() {
    const client = getSupabaseClient();
    if (!client || !session?.user.id || !selectedStudent) return;
    if (isCoach && !canManageFiles) { setError('Sua permissão não libera o envio de arquivos.'); return; }
    setSaving(true); setError(''); setNotice('');
    let objectPath = '';
    let metadataId = '';
    try {
      const selection = await DocumentPicker.getDocumentAsync({
        type: ['application/pdf', 'image/jpeg', 'image/png'],
        multiple: false,
        copyToCacheDirectory: true,
      });
      if (selection.canceled || !selection.assets[0]) return;
      const asset = selection.assets[0];
      const mimeType = asset.mimeType || (asset.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : '');
      if (!['application/pdf', 'image/jpeg', 'image/png'].includes(mimeType)) throw new Error('Escolha um PDF, JPG ou PNG.');
      if (!asset.size || asset.size > 15728640) throw new Error('O arquivo precisa ter até 15 MB.');
      const category = isCoach ? 'document' : mimeType.startsWith('image/') ? 'progress_photo' : 'assessment_attachment';
      const { data, error: registerError } = await client.rpc('register_workspace_file', {
        target_student: selectedStudent,
        target_file_name: asset.name,
        target_mime_type: mimeType,
        target_byte_size: asset.size,
        target_category: category,
      });
      if (registerError) throw registerError;
      const fileRecord = Array.isArray(data) ? data[0] : data;
      if (!fileRecord?.id || !fileRecord?.object_path) throw new Error('O cadastro seguro do arquivo não retornou um caminho.');
      metadataId = fileRecord.id;
      objectPath = fileRecord.object_path;
      const content = asset.file ? await asset.file.arrayBuffer() : await new File(asset.uri).arrayBuffer();
      const { error: uploadError } = await client.storage.from(bucket).upload(objectPath, content, { contentType: mimeType, upsert: false });
      if (uploadError) throw uploadError;
      setNotice('Arquivo enviado para o espaço privado da consultoria.');
      await reload();
    } catch (uploadError) {
      if (objectPath) {
        await client.storage.from(bucket).remove([objectPath]);
        if (metadataId) await client.rpc('mark_workspace_file_deleted', { target_file: metadataId });
      }
      setError(messageFor(uploadError));
    } finally { setSaving(false); }
  }

  async function openFile(file: WorkspaceFile) {
    const client = getSupabaseClient();
    if (!client) return;
    setSaving(true); setError('');
    try {
      const { data, error: urlError } = await client.storage.from(bucket).createSignedUrl(file.object_path, 60);
      if (urlError || !data?.signedUrl) throw urlError ?? new Error('Não foi possível abrir o arquivo.');
      await Linking.openURL(data.signedUrl);
    } catch (openError) { setError(messageFor(openError)); }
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
      setNotice('Arquivo removido e registro atualizado.');
      await reload();
    } catch (deleteError) { setError(messageFor(deleteError)); }
    finally { setSaving(false); }
  }

  return <AccountPage title="Arquivos" subtitle="Documentos e imagens ficam em armazenamento privado com acesso por vínculo.">
    {loading ? <AccountLoader label="Carregando arquivos…" /> : null}
    <AccountMessage kind="error">{error}</AccountMessage><AccountMessage kind="success">{notice}</AccountMessage>
    <AccountPanel title={isCoach ? 'Selecionar aluno' : 'Meus arquivos'}>
      {isCoach && students.length === 0 ? <Text style={accountStyles.muted}>Não há alunos ativos para vincular um arquivo.</Text> : null}
      {isCoach ? <View style={styles.studentList}>{students.map((student) => <AccountButton key={student.id} label={`${selectedStudent === student.id ? '✓ ' : ''}${student.full_name}`} secondary disabled={saving} onPress={() => setSelectedStudent(student.id)} />)}</View> : null}
      {selectedStudent && (!isCoach || canManageFiles) ? <AccountButton label={saving ? 'Aguarde…' : 'Selecionar PDF ou imagem'} disabled={saving} onPress={() => void upload()} /> : null}
      {isCoach && canReadFiles && !canManageFiles ? <Text style={accountStyles.muted}>Seu papel permite consultar arquivos, mas não enviar ou remover.</Text> : null}
      <Text style={accountStyles.muted}>Aceitos: PDF, JPG e PNG até 15 MB. O link de leitura expira após um minuto.</Text>
    </AccountPanel>
    <AccountPanel title="Arquivos disponíveis">
      {!canReadFiles && isCoach ? <Text style={accountStyles.muted}>Seu papel não permite consultar arquivos.</Text> : files.length === 0 ? <Text style={accountStyles.muted}>Nenhum arquivo está disponível para esta conta.</Text> : files.map((file) => {
        const student = Array.isArray(file.students) ? file.students[0] : file.students;
        return <View key={file.id} style={styles.fileRow}>
          <Text style={accountStyles.strong}>{file.file_name}</Text>
          <Text style={accountStyles.muted}>{categoryLabel(file.category)}{student?.full_name ? ` · ${student.full_name}` : ''} · {Math.ceil(file.byte_size / 1024)} KB</Text>
          <Text style={accountStyles.muted}>Enviado em {new Date(file.created_at).toLocaleDateString('pt-BR')}</Text>
          <View style={styles.actions}>
            <AccountButton label="Abrir arquivo" secondary disabled={saving} onPress={() => void openFile(file)} />
            {isCoach ? canManageFiles ? <AccountButton label="Remover" secondary disabled={saving} onPress={() => void deleteFile(file)} /> : null : file.uploaded_by === session?.user.id ? <AccountButton label="Remover" secondary disabled={saving} onPress={() => void deleteFile(file)} /> : null}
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
