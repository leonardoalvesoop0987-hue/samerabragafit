import { router, useFocusEffect, type Href } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { colors, radius, spacing } from '@/constants/theme';
import { getSupabaseClient } from '@/lib/supabase';
import { useAuth } from '@/features/auth/auth-context';
import { getCoachWorkspaceId } from './student-service';
import { StudentAccessQueue } from './student-access-queue';

type StudentRow = { id: string; full_name: string; email: string | null; status: 'pending' | 'active' | 'inactive' | 'deleted' };

export function StudentManagementScreen() {
  const { session } = useAuth();
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [isOwner, setIsOwner] = useState(false);
  const [recovery, setRecovery] = useState<{ name: string; link: string }>();
  const [recoveryBusy, setRecoveryBusy] = useState(false);
  const [recoveryMessage, setRecoveryMessage] = useState('');

  const loadStudents = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client || !session?.user.id) {
      setError('O ambiente Supabase ainda não está conectado.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setIsOwner(false);
    setError('');
    try {
      const workspaceId = await getCoachWorkspaceId(client, session.user.id);
      const [{ data, error: queryError }, { data: ownedWorkspace }] = await Promise.all([
        client.from('students').select('id, full_name, email, status')
          .eq('workspace_id', workspaceId).neq('status', 'deleted').order('full_name'),
        client.from('workspaces').select('id').eq('id', workspaceId).eq('owner_id', session.user.id).maybeSingle(),
      ]);
      if (queryError) throw queryError;
      setIsOwner(Boolean(ownedWorkspace));
      setStudents((data ?? []) as StudentRow[]);
    } catch {
      setError('Não foi possível carregar os alunos. Confira a conexão e as permissões da conta.');
    } finally {
      setLoading(false);
    }
  }, [session?.user.id]);

  useFocusEffect(useCallback(() => {
    void loadStudents();
    return () => { setRecovery(undefined); setRecoveryMessage(''); };
  }, [loadStudents]));

  async function generateRecovery(student: StudentRow) {
    if (!session || recoveryBusy) return;
    setRecoveryBusy(true);
    setRecovery(undefined);
    setRecoveryMessage('');
    try {
      const response = await fetch('/api/auth/student-recovery-link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ studentId: student.id }),
      });
      const result = await response.json() as { link?: string };
      if (!response.ok || !result.link) throw new Error('Link indisponível.');
      setRecovery({ name: student.full_name, link: result.link });
    } catch {
      setRecoveryMessage('O link não pôde ser gerado. Confira a sessão e tente novamente.');
    } finally {
      setRecoveryBusy(false);
    }
  }

  async function copyRecovery() {
    if (!recovery) return;
    try {
      if (!await Clipboard.setStringAsync(recovery.link)) throw new Error('Cópia indisponível.');
      setRecoveryMessage('Link copiado. Compartilhe apenas com o aluno identificado.');
    } catch {
      setRecoveryMessage('Selecione o endereço acima para copiar o link.');
    }
  }

  const normalizedQuery = query.trim().toLocaleLowerCase('pt-BR');
  const visibleStudents = students.filter((student) => `${student.full_name} ${student.email ?? ''}`.toLocaleLowerCase('pt-BR').includes(normalizedQuery));

  return (
    <SafeAreaView style={styles.page}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.eyebrow}>ÁREA PRIVADA</Text>
        <View style={styles.header}><View><Text style={styles.kicker}>Consultoria</Text><Text style={styles.title}>Alunos</Text></View><Text style={styles.count}>{students.length} cadastros</Text></View>
        <TextInput accessibilityLabel="Buscar alunos pelo nome ou e-mail" onChangeText={setQuery} placeholder="Buscar por nome ou e-mail" placeholderTextColor={colors.muted} style={styles.search} value={query} />
        <Pressable accessibilityRole="button" onPress={() => router.push('/invite-student')} style={styles.button}><Text style={styles.buttonText}>Convidar aluno</Text></Pressable>
        {loading ? <ActivityIndicator color={colors.purple} style={styles.loading} /> : null}
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        {!loading && !error && visibleStudents.length === 0 ? <Text style={styles.empty}>{students.length ? 'Nenhum aluno corresponde à busca.' : 'Ainda não há alunos neste espaço.'}</Text> : null}
        {recovery ? <View style={styles.rowCopy}>
          <Text style={styles.name}>Recuperação de {recovery.name}</Text>
          <Text style={styles.email}>Confirme a identidade da pessoa antes de compartilhar o link individual.</Text>
          <Text selectable style={styles.email}>{recovery.link}</Text>
          <Pressable accessibilityRole="button" onPress={() => void copyRecovery()} style={styles.button}><Text style={styles.buttonText}>Copiar link de recuperação</Text></Pressable>
          <Pressable accessibilityRole="button" onPress={() => { setRecovery(undefined); setRecoveryMessage(''); }} style={styles.recoveryAction}><Text style={styles.recoveryText}>Fechar</Text></Pressable>
        </View> : null}
        {recoveryMessage ? <Text accessibilityRole="alert" style={styles.email}>{recoveryMessage}</Text> : null}
        {!loading && !error ? <StudentAccessQueue isOwner={isOwner} /> : null}
        {!loading && !error ? visibleStudents.map((student) => <View key={student.id} style={styles.row}>
          <View style={styles.rowCopy}>
            <Text style={styles.name}>{student.full_name}</Text><Text style={styles.email}>{student.email ?? 'Sem e-mail'}</Text>
            {student.status === 'active' ? <Pressable accessibilityRole="button"
              onPress={() => router.push({ pathname: '/student-training', params: { studentId: student.id } } as unknown as Href)} style={styles.recoveryAction}>
              <Text style={styles.recoveryText}>Treinos</Text>
            </Pressable> : null}
            {isOwner && student.status === 'active' ? <Pressable accessibilityRole="button"
              onPress={() => router.push({ pathname: '/student-intake-detail', params: { studentId: student.id } })} style={styles.recoveryAction}>
              <Text style={styles.recoveryText}>Ver ficha inicial</Text>
            </Pressable> : null}
            {Platform.OS === 'web' && isOwner && student.status === 'active' && student.email ? (
              <Pressable accessibilityRole="button" disabled={recoveryBusy} onPress={() => void generateRecovery(student)} style={styles.recoveryAction}>
                <Text style={styles.recoveryText}>Gerar link de recuperação</Text>
              </Pressable>
            ) : null}
          </View>
          <Text style={[styles.status, student.status === 'active' && styles.statusActive]}>{student.status === 'active' ? 'Ativo' : student.status === 'pending' ? 'Convite pendente' : 'Inativo'}</Text>
        </View>) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.canvas, paddingHorizontal: spacing.lg },
  scroll: { flex: 1 },
  content: { width: '100%', maxWidth: 640, alignSelf: 'center', paddingVertical: spacing.lg, gap: spacing.md },
  eyebrow: { color: colors.purpleDark, fontSize: 11, fontWeight: '700', letterSpacing: 0.5 },
  header: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  kicker: { color: colors.muted, fontSize: 13 },
  title: { color: colors.ink, fontSize: 28, fontWeight: '700' },
  count: { color: colors.muted, fontSize: 13, paddingBottom: 4 },
  search: { minHeight: 48, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, backgroundColor: colors.surface, color: colors.ink, fontSize: 14 },
  button: { minHeight: 48, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.purple, borderRadius: radius.sm },
  buttonText: { color: colors.surface, fontSize: 15, fontWeight: '700' },
  loading: { marginTop: spacing.xl },
  error: { color: colors.danger, fontSize: 14, lineHeight: 20 },
  empty: { color: colors.muted, fontSize: 14, marginTop: spacing.xl },
  row: { minHeight: 68, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, backgroundColor: colors.surface },
  rowCopy: { flex: 1, gap: 3 },
  name: { color: colors.ink, fontSize: 15, fontWeight: '700' },
  email: { color: colors.muted, fontSize: 13 },
  recoveryAction: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  recoveryText: { color: colors.purpleDark, fontSize: 13, fontWeight: '600' },
  status: { color: colors.warning, fontSize: 12, fontWeight: '600' },
  statusActive: { color: colors.purpleDark },
});
