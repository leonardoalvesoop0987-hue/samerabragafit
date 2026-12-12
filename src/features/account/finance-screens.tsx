import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import * as Linking from 'expo-linking';
import { useFocusEffect } from 'expo-router';

import { createInviteRequestId, getCoachWorkspaceId } from '@/features/coach/student-service';
import { useAuth } from '@/features/auth/auth-context';
import { getSupabaseClient } from '@/lib/supabase';
import { colors, radius, spacing } from '@/constants/theme';

import {
  archiveBillingPlan,
  cancelInvoice,
  createInvoiceRequestId,
  dateInTimezonePlusDays,
  formatBrl,
  issueInvoice,
  listBillingPlans,
  listInvoices,
  listMyInvoices,
  loadStudentWorkspaceProfile,
  loadCoachWorkspaceProfile,
  markInvoicePaid,
  saveBillingPlan,
  type BillingPlan,
  type Invoice,
} from './account-service';
import { AccountButton, AccountField, AccountLoader, AccountMessage, AccountPage, AccountPanel, accountStyles } from './account-ui';
import { createPrivateFileUrl, listInvoiceProofs, uploadPrivateFile, type InvoiceProof, type PrivateFileAsset, type PrivateFileUpload } from './private-files-service';

type StudentOption = { id: string; full_name: string };
type InvoiceFilter = 'all' | 'open' | 'paid' | 'cancelled';
type PlanPeriod = BillingPlan['billing_period'];

const periods: Array<{ value: PlanPeriod; label: string }> = [
  { value: 'monthly', label: 'Mensal' },
  { value: 'weekly', label: 'Semanal' },
  { value: 'quarterly', label: 'Trimestral' },
  { value: 'one_time', label: 'Avulso' },
];

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Não foi possível concluir esta ação.';
}

function amountToCents(value: string) {
  const normalized = value.trim().replace(/\s|R\$/gi, '');
  const decimal = normalized.includes(',')
    ? normalized.replace(/\./g, '').replace(',', '.')
    : normalized.replace(/[^0-9.]/g, '');
  const amount = Number(decimal);
  return Number.isFinite(amount) ? Math.round(amount * 100) : 0;
}

function centsToInput(value: number) {
  return (value / 100).toFixed(2).replace('.', ',');
}

function dateLabel(date: string) {
  const parts = date.split('-');
  return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : date;
}

function statusLabel(invoice: Invoice, timezone: string) {
  if (invoice.status === 'paid') return 'Paga';
  if (invoice.status === 'cancelled') return 'Cancelada';
  return invoice.due_date < dateInTimezonePlusDays(timezone, 0) ? 'Em atraso' : 'Em aberto';
}

export function CoachFinanceScreen() {
  const { session } = useAuth();
  return <CoachFinanceContent key={session?.user.id ?? 'signed-out'} userId={session?.user.id} />;
}

function CoachFinanceContent({ userId }: { userId?: string }) {
  const [workspaceId, setWorkspaceId] = useState('');
  const [timezone, setTimezone] = useState('America/Sao_Paulo');
  const [students, setStudents] = useState<StudentOption[]>([]);
  const [plans, setPlans] = useState<BillingPlan[]>([]);
  const [invoices, setInvoices] = useState<Array<Invoice & { students: { full_name: string } | null }>>([]);
  const [selectedStudent, setSelectedStudent] = useState('');
  const [selectedPlan, setSelectedPlan] = useState('');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [planId, setPlanId] = useState('');
  const [planName, setPlanName] = useState('');
  const [planAmount, setPlanAmount] = useState('');
  const [planPeriod, setPlanPeriod] = useState<PlanPeriod>('monthly');
  const [filter, setFilter] = useState<InvoiceFilter>('all');
  const [loading, setLoading] = useState(true);
  const [canReadBilling, setCanReadBilling] = useState(false);
  const [canManageBilling, setCanManageBilling] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const requestId = useRef(createInvoiceRequestId());

  const reload = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client || !userId) throw new Error('Conecte sua conta para abrir as finanças.');
    const nextWorkspaceId = await getCoachWorkspaceId(client, userId);
    const [readPermission, managePermission] = await Promise.all([
      client.rpc('has_workspace_permission', { target_workspace: nextWorkspaceId, target_permission: 'billing.read' }),
      client.rpc('has_workspace_permission', { target_workspace: nextWorkspaceId, target_permission: 'billing.manage' }),
    ]);
    if (readPermission.error) throw readPermission.error;
    if (managePermission.error) throw managePermission.error;
    const canRead = Boolean(readPermission.data || managePermission.data);
    const canManage = Boolean(managePermission.data);
    setCanReadBilling(canRead);
    setCanManageBilling(canManage);
    if (!canRead) throw new Error('Seu papel não permite consultar as finanças desta consultoria.');
    const [workspace, studentResult, nextPlans, nextInvoices] = await Promise.all([
      loadCoachWorkspaceProfile(client, userId),
      client.from('students').select('id,full_name').eq('workspace_id', nextWorkspaceId).eq('status', 'active').order('full_name'),
      listBillingPlans(client, nextWorkspaceId),
      listInvoices(client, nextWorkspaceId),
    ]);
    if (studentResult.error) throw studentResult.error;
    setWorkspaceId(nextWorkspaceId);
    setTimezone(workspace.timezone);
    setStudents((studentResult.data ?? []) as StudentOption[]);
    setPlans(nextPlans);
    setInvoices(nextInvoices);
    setSelectedStudent((current) => studentResult.data?.some((student) => student.id === current) ? current : studentResult.data?.[0]?.id ?? '');
    setDueDate((current) => current || dateInTimezonePlusDays(workspace.timezone, 30));
  }, [userId]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(reload).catch((loadError: unknown) => { if (active) setError(errorMessage(loadError)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reload]);

  function selectPlanForInvoice(plan: BillingPlan | null) {
    setSelectedPlan(plan?.id ?? '');
    if (plan) {
      setDescription(plan.name);
      setAmount(centsToInput(plan.price_cents));
    }
  }

  function editPlan(plan: BillingPlan) {
    setPlanId(plan.id);
    setPlanName(plan.name);
    setPlanAmount(centsToInput(plan.price_cents));
    setPlanPeriod(plan.billing_period);
  }

  function clearPlanEditor() {
    setPlanId('');
    setPlanName('');
    setPlanAmount('');
    setPlanPeriod('monthly');
  }

  async function savePlan() {
    const client = getSupabaseClient();
    const cents = amountToCents(planAmount);
    if (!client || !workspaceId || !canManageBilling) return;
    if (!planName.trim() || cents <= 0) { setError('Informe o nome do plano e um valor maior que zero.'); return; }
    setSaving(true); setError(''); setNotice('');
    try {
      await saveBillingPlan(client, { workspaceId, planId: planId || null, name: planName, priceCents: cents, period: planPeriod });
      clearPlanEditor();
      await reload();
      setNotice('Plano salvo. Faturas já emitidas mantêm o valor original.');
    } catch (saveError) { setError(errorMessage(saveError)); }
    finally { setSaving(false); }
  }

  async function archivePlan(plan: BillingPlan) {
    const client = getSupabaseClient();
    if (!client || !canManageBilling) return;
    setSaving(true); setError(''); setNotice('');
    try {
      await archiveBillingPlan(client, plan.id);
      if (selectedPlan === plan.id) selectPlanForInvoice(null);
      await reload();
      setNotice('Plano arquivado. As faturas antigas continuam no histórico.');
    } catch (archiveError) { setError(errorMessage(archiveError)); }
    finally { setSaving(false); }
  }

  async function createInvoice() {
    const client = getSupabaseClient();
    const cents = amountToCents(amount);
    if (!client || !canManageBilling) return;
    if (!selectedStudent) { setError('Selecione um aluno ativo.'); return; }
    if (!selectedPlan && (!description.trim() || cents <= 0)) { setError('Informe a descrição e um valor maior que zero, ou escolha um plano.'); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) { setError('Informe o vencimento no formato AAAA-MM-DD.'); return; }
    setSaving(true); setError(''); setNotice('');
    try {
      await issueInvoice(client, {
        studentId: selectedStudent,
        description: description || plans.find((plan) => plan.id === selectedPlan)?.name || 'Fatura',
        amountCents: cents,
        dueDate,
        requestId: requestId.current,
        billingPlanId: selectedPlan || null,
      });
      requestId.current = createInvoiceRequestId();
      setDescription(''); setAmount(''); setSelectedPlan('');
      await reload();
      setNotice('Fatura emitida. O aluno verá a atualização ao entrar na conta.');
    } catch (createError) { setError(errorMessage(createError)); }
    finally { setSaving(false); }
  }

  function confirmInvoiceAction(invoice: Invoice, action: 'paid' | 'cancelled') {
    const title = action === 'paid' ? 'Registrar baixa manual?' : 'Cancelar esta fatura?';
    const description = action === 'paid'
      ? 'O status mudará para paga e o evento ficará no histórico.'
      : 'A fatura ficará cancelada e o histórico será preservado.';
    Alert.alert(title, description, [
      { text: 'Voltar', style: 'cancel' },
      { text: action === 'paid' ? 'Registrar baixa' : 'Cancelar fatura', style: action === 'paid' ? 'default' : 'destructive', onPress: () => void mutateInvoice(invoice.id, action) },
    ]);
  }

  async function mutateInvoice(invoiceId: string, action: 'paid' | 'cancelled') {
    const client = getSupabaseClient();
    if (!client || !canManageBilling) return;
    setSaving(true); setError(''); setNotice('');
    try {
      if (action === 'paid') await markInvoicePaid(client, invoiceId);
      else await cancelInvoice(client, invoiceId);
      await reload();
      setNotice(action === 'paid' ? 'Baixa registrada. Repetir a ação mantém uma única baixa.' : 'Fatura cancelada.');
    } catch (updateError) { setError(errorMessage(updateError)); }
    finally { setSaving(false); }
  }

  const visibleInvoices = invoices.filter((invoice) => filter === 'all' || invoice.status === filter);
  const openTotal = invoices.filter((invoice) => invoice.status === 'open').reduce((total, invoice) => total + invoice.amount_cents, 0);
  const paidTotal = invoices.filter((invoice) => invoice.status === 'paid').reduce((total, invoice) => total + invoice.amount_cents, 0);

  return (
    <AccountPage title="Finanças" subtitle="Cadastre planos e acompanhe faturas em reais. A baixa é manual, sem cobrança eletrônica.">
      {loading ? <AccountLoader label="Carregando alunos, planos e faturas…" /> : null}
      <AccountMessage kind="error">{error}</AccountMessage>
      <AccountMessage kind="success">{notice}</AccountMessage>
      {!loading && canReadBilling ? <>
        <AccountPanel title="Totais registrados">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 18 }}>
            <Metric label="Em aberto" value={formatBrl(openTotal)} />
            <Metric label="Baixado" value={formatBrl(paidTotal)} />
          </View>
        </AccountPanel>
        {canManageBilling ? <AccountPanel title={planId ? 'Editar plano' : 'Novo plano'}>
          <AccountField label="Nome do plano" value={planName} onChangeText={setPlanName} placeholder="Ex.: Acompanhamento mensal" maxLength={120} />
          <AccountField label="Valor em reais" value={planAmount} onChangeText={setPlanAmount} keyboardType="decimal-pad" placeholder="Ex.: 180,00" />
          <View style={styles.choices}>
            {periods.map((period) => <Choice key={period.value} label={period.label} selected={planPeriod === period.value} onPress={() => setPlanPeriod(period.value)} />)}
          </View>
          <View style={styles.actions}>
            {planId ? <AccountButton label="Cancelar edição" secondary onPress={clearPlanEditor} disabled={saving} /> : null}
            <AccountButton label={saving ? 'Salvando…' : planId ? 'Salvar plano' : 'Criar plano'} onPress={() => void savePlan()} disabled={saving} />
          </View>
        </AccountPanel> : null}
        <AccountPanel title="Planos da consultoria">
          {plans.length === 0 ? <Text style={accountStyles.muted}>Nenhum plano criado. Cadastre um plano acima; ele pode ser arquivado sem alterar as faturas antigas.</Text> : null}
          {plans.map((plan) => (
            <View key={plan.id} style={styles.planRow}>
              <View style={styles.copy}>
                <Text style={accountStyles.strong}>{plan.name}</Text>
                <Text style={accountStyles.muted}>{formatBrl(plan.price_cents)} · {periods.find((period) => period.value === plan.billing_period)?.label} · {plan.active ? 'Ativo' : 'Arquivado'}</Text>
              </View>
              {plan.active && canManageBilling ? <>
                <SmallAction label="Editar" onPress={() => editPlan(plan)} />
                <SmallAction label="Arquivar" onPress={() => void archivePlan(plan)} disabled={saving} />
              </> : null}
            </View>
          ))}
        </AccountPanel>
        {canManageBilling ? <AccountPanel title="Emitir fatura">
          {students.length === 0 ? <Text style={accountStyles.muted}>Nenhum aluno ativo está vinculado. Ative um aluno antes de emitir uma fatura.</Text> : <>
            <Text style={styles.label}>Aluno</Text>
            <View style={styles.choices}>
              {students.map((student) => <Choice key={student.id} label={student.full_name} selected={selectedStudent === student.id} onPress={() => setSelectedStudent(student.id)} />)}
            </View>
            <Text style={styles.label}>Usar um plano</Text>
            <View style={styles.choices}>
              <Choice label="Fatura avulsa" selected={!selectedPlan} onPress={() => selectPlanForInvoice(null)} />
              {plans.filter((plan) => plan.active).map((plan) => <Choice key={plan.id} label={`${plan.name} · ${formatBrl(plan.price_cents)}`} selected={selectedPlan === plan.id} onPress={() => selectPlanForInvoice(plan)} />)}
            </View>
            <AccountField label="Descrição" value={description} onChangeText={setDescription} placeholder="Ex.: Acompanhamento do mês" maxLength={240} />
            <AccountField label="Valor em reais" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="Ex.: 180,00" />
            <AccountField label={`Vencimento (${timezone})`} value={dueDate} onChangeText={setDueDate} keyboardType="numbers-and-punctuation" placeholder="AAAA-MM-DD" />
            <AccountButton label={saving ? 'Emitindo…' : 'Emitir fatura'} onPress={() => void createInvoice()} disabled={saving || !selectedStudent} />
            <Text style={accountStyles.muted}>O identificador da tentativa é mantido ao repetir uma chamada que falhou. Valores e vencimento são validados no servidor.</Text>
          </>}
        </AccountPanel> : null}
        <AccountPanel title="Faturas">
          <View style={styles.choices}>
            {(['all', 'open', 'paid', 'cancelled'] as const).map((value) => <Choice key={value} label={filterLabel(value)} selected={filter === value} onPress={() => setFilter(value)} />)}
          </View>
          {visibleInvoices.length === 0 ? <Text style={accountStyles.muted}>Não há faturas neste filtro. As faturas emitidas aparecem aqui depois de recarregar.</Text> : null}
          {visibleInvoices.map((invoice) => (
            <View key={invoice.id} style={styles.invoiceCard}>
              <View style={styles.copy}>
                <Text style={accountStyles.strong}>{invoice.description}</Text>
                <Text style={accountStyles.muted}>{invoice.students?.full_name ?? 'Aluno'} · vence {dateLabel(invoice.due_date)}</Text>
                <Text style={styles.invoiceAmount}>{formatBrl(invoice.amount_cents)} · {statusLabel(invoice, timezone)}</Text>
                {invoice.paid_at ? <Text style={accountStyles.muted}>Baixa em {new Date(invoice.paid_at).toLocaleDateString('pt-BR')}</Text> : null}
              </View>
              {invoice.status === 'open' && canManageBilling ? <View style={styles.invoiceActions}>
                <SmallAction label="Dar baixa" onPress={() => confirmInvoiceAction(invoice, 'paid')} disabled={saving} />
                <SmallAction label="Cancelar" onPress={() => confirmInvoiceAction(invoice, 'cancelled')} disabled={saving} />
              </View> : null}
            </View>
          ))}
        </AccountPanel>
        <AccountButton label="Atualizar dados" secondary onPress={() => { setLoading(true); setError(''); void reload().catch((loadError: unknown) => setError(errorMessage(loadError))).finally(() => setLoading(false)); }} disabled={saving || loading} />
      </> : null}
    </AccountPage>
  );
}

function filterLabel(filter: InvoiceFilter) {
  return filter === 'all' ? 'Todas' : filter === 'open' ? 'Em aberto' : filter === 'paid' ? 'Pagas' : 'Canceladas';
}

function Metric({ label, value }: { label: string; value: string }) {
  return <View style={styles.metric}><Text style={accountStyles.muted}>{label}</Text><Text style={styles.metricValue}>{value}</Text></View>;
}

function Choice({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityState={{ selected }} onPress={onPress} style={[styles.choice, selected && styles.choiceSelected]}><Text style={[styles.choiceText, selected && styles.choiceTextSelected]}>{label}</Text></Pressable>;
}

function SmallAction({ label, onPress, disabled = false }: { label: string; onPress: () => void; disabled?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={styles.smallAction}><Text style={styles.smallActionText}>{label}</Text></Pressable>;
}

export function StudentInvoicesScreen() {
  const { session } = useAuth();
  return <StudentInvoicesContent key={session?.user.id ?? 'signed-out'} userId={session?.user.id} />;
}

function StudentInvoicesContent({ userId }: { userId?: string }) {
  const [profile, setProfile] = useState<Awaited<ReturnType<typeof loadStudentWorkspaceProfile>>>(null);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [proofs, setProofs] = useState<InvoiceProof[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [pendingProof, setPendingProof] = useState<PrivateFileUpload | null>(null);

  const reload = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client || !userId) throw new Error('Conecte sua conta para consultar as faturas.');
    const [workspace, rows] = await Promise.all([
      loadStudentWorkspaceProfile(client, userId),
      listMyInvoices(client),
    ]);
    const invoiceProofs = await listInvoiceProofs(client, rows.map((invoice) => invoice.id));
    setProfile(workspace);
    setInvoices(rows);
    setProofs(invoiceProofs);
    setError('');
  }, [userId]);

  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true);
    void Promise.resolve().then(reload).catch((loadError: unknown) => { if (active) setError(errorMessage(loadError)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reload]));

  async function sendProof(upload: PrivateFileUpload) {
    const client = getSupabaseClient();
    if (!client) return;
    setSaving(true); setError(''); setNotice('');
    try {
      await uploadPrivateFile(client, upload);
      setPendingProof(null);
      setNotice('Comprovante anexado. A fatura continua com a mesma situação até a consultoria registrar a baixa.');
      void reload().catch((loadError: unknown) => setError(`Comprovante anexado, mas a lista não atualizou. ${errorMessage(loadError)}`));
    } catch (uploadError) { setError(errorMessage(uploadError)); }
    finally { setSaving(false); }
  }

  function proofUpload(invoice: Invoice, asset: PrivateFileAsset) {
    if (!['application/pdf', 'image/jpeg', 'image/png'].includes(asset.mimeType)) throw new Error('Escolha um PDF, JPG ou PNG.');
    if (!asset.size || asset.size > 15728640) throw new Error('O comprovante precisa ter até 15 MB.');
    return { asset, category: 'document' as const, studentId: invoice.student_id, invoiceId: invoice.id, requestId: createInviteRequestId() };
  }

  async function pickProof(invoice: Invoice, fromPhotos: boolean) {
    if (invoice.status === 'cancelled') return;
    try {
      let asset: PrivateFileAsset;
      if (fromPhotos) {
        const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!permission.granted) { setError('Permita o acesso às Fotos para escolher uma imagem.'); return; }
        const selection = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9 });
        if (selection.canceled || !selection.assets[0]) return;
        const photo = selection.assets[0];
        asset = {
          uri: photo.uri,
          name: photo.fileName || `comprovante-${new Date().toISOString().slice(0, 10)}.${photo.mimeType === 'image/png' ? 'png' : 'jpg'}`,
          mimeType: photo.mimeType ?? 'image/jpeg', size: photo.fileSize ?? photo.file?.size ?? 0, file: photo.file,
        };
      } else {
        const selection = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/jpeg', 'image/png'], multiple: false, copyToCacheDirectory: true });
        if (selection.canceled || !selection.assets[0]) return;
        const file = selection.assets[0];
        asset = { uri: file.uri, name: file.name, mimeType: file.mimeType || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : ''), size: file.size ?? 0, file: file.file };
      }
      const upload = proofUpload(invoice, asset);
      setPendingProof(upload);
      await sendProof(upload);
    } catch (pickError) { setError(errorMessage(pickError)); }
  }

  async function openProof(file: InvoiceProof) {
    const client = getSupabaseClient();
    if (!client) return;
    setSaving(true); setError('');
    try { await Linking.openURL(await createPrivateFileUrl(client, file.object_path)); }
    catch (openError) { setError(`${errorMessage(openError)} Toque no comprovante novamente para solicitar outro link.`); }
    finally { setSaving(false); }
  }

  function retryList() {
    setLoading(true); setError('');
    void reload().catch((loadError: unknown) => setError(errorMessage(loadError))).finally(() => setLoading(false));
  }

  return (
    <AccountPage title="Faturas" subtitle="Cobranças emitidas pela sua consultoria e baixas já registradas.">
      {loading ? <AccountLoader label="Carregando suas faturas…" /> : null}
      <AccountMessage kind="error">{error}</AccountMessage>
      <AccountMessage kind="success">{notice}</AccountMessage>
      {error && !loading ? <AccountButton label="Atualizar faturas" secondary disabled={saving} onPress={retryList} /> : null}
      {!loading && invoices.length === 0 && !error ? <AccountPanel title="Nenhuma fatura">
        <Text style={accountStyles.muted}>Quando a consultoria emitir uma fatura para o seu vínculo, ela aparecerá aqui.</Text>
      </AccountPanel> : null}
      {invoices.map((invoice) => (
        <AccountPanel key={invoice.id} title={invoice.description}>
          <Text style={styles.studentInvoiceAmount}>{formatBrl(invoice.amount_cents)}</Text>
          <Text style={accountStyles.body}>Vencimento: {dateLabel(invoice.due_date)}</Text>
          <Text style={accountStyles.body}>Situação: {statusLabel(invoice, profile?.timezone ?? 'America/Sao_Paulo')}</Text>
          <Text style={accountStyles.muted}>Emitida em {dateLabel(invoice.issued_at.slice(0, 10))}.</Text>
          {invoice.paid_at ? <Text style={accountStyles.muted}>Baixa registrada em {new Date(invoice.paid_at).toLocaleDateString('pt-BR')}.</Text> : null}
          {invoice.cancelled_at ? <Text style={accountStyles.muted}>Cancelada em {new Date(invoice.cancelled_at).toLocaleDateString('pt-BR')}.</Text> : null}
          <Text style={accountStyles.muted}>Anexar um comprovante não altera o valor nem a situação da fatura.</Text>
          {proofs.filter((proof) => proof.invoice_id === invoice.id).map((proof) => <AccountButton key={proof.id} label={`Abrir comprovante · ${proof.file_name}`} secondary disabled={saving} onPress={() => void openProof(proof)} />)}
          {invoice.status !== 'cancelled' ? pendingProof?.invoiceId === invoice.id
            ? <AccountButton label={saving ? 'Enviando…' : 'Tentar envio novamente'} secondary disabled={saving} onPress={() => void sendProof(pendingProof)} />
            : <View style={styles.actions}><AccountButton label={saving ? 'Aguarde…' : 'Anexar PDF ou imagem'} disabled={saving} onPress={() => void pickProof(invoice, false)} /><AccountButton label={saving ? 'Aguarde…' : 'Escolher foto'} secondary disabled={saving} onPress={() => void pickProof(invoice, true)} /></View>
            : <Text style={accountStyles.muted}>Uma fatura cancelada não aceita novos anexos.</Text>}
        </AccountPanel>
      ))}
      {!loading ? <AccountButton label="Atualizar faturas" secondary onPress={() => { setLoading(true); setError(''); void reload().catch((loadError: unknown) => setError(errorMessage(loadError))).finally(() => setLoading(false)); }} /> : null}
    </AccountPage>
  );
}

const styles = {
  choices: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: spacing.xs },
  choice: { minHeight: 38, justifyContent: 'center' as const, paddingHorizontal: spacing.md, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface },
  choiceSelected: { borderColor: colors.purple, backgroundColor: '#F1E9FA' },
  choiceText: { color: colors.muted, fontSize: 12, fontWeight: '600' as const },
  choiceTextSelected: { color: colors.purpleDark },
  actions: { flexDirection: 'row' as const, justifyContent: 'flex-end' as const, flexWrap: 'wrap' as const, gap: spacing.sm },
  label: { color: colors.ink, fontSize: 13, fontWeight: '600' as const, marginBottom: -spacing.xs },
  planRow: { minHeight: 64, flexDirection: 'row' as const, alignItems: 'center' as const, gap: spacing.xs, borderTopWidth: 1, borderTopColor: colors.line, paddingVertical: spacing.sm },
  copy: { flex: 1, gap: 3 },
  smallAction: { minHeight: 38, justifyContent: 'center' as const, paddingHorizontal: spacing.sm, borderRadius: radius.sm, backgroundColor: '#F1E9FA' },
  smallActionText: { color: colors.purpleDark, fontSize: 12, fontWeight: '700' as const },
  metric: { minWidth: 120, gap: 3 },
  metricValue: { color: colors.ink, fontSize: 19, fontWeight: '700' as const },
  invoiceCard: { gap: spacing.sm, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: spacing.md },
  invoiceAmount: { color: colors.ink, fontSize: 15, fontWeight: '700' as const },
  invoiceActions: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: spacing.sm },
  studentInvoiceAmount: { color: colors.purpleDark, fontSize: 22, fontWeight: '700' as const },
};
