import type { SupabaseClient } from '@supabase/supabase-js';

import { createInviteRequestId, getCoachWorkspaceId } from '@/features/coach/student-service';

export type WorkspaceProfile = {
  id: string;
  name: string;
  presentation: string;
  support_whatsapp: string | null;
  support_email: string | null;
  timezone: string;
  public_contact_enabled: boolean;
};

export type UserPreferences = {
  training_updates: boolean;
  billing_updates: boolean;
  product_updates: boolean;
  assessment_updates: boolean;
};

export type Invoice = {
  id: string;
  workspace_id: string;
  student_id: string;
  billing_plan_id: string | null;
  description: string;
  amount_cents: number;
  currency: 'BRL';
  due_date: string;
  status: 'open' | 'paid' | 'cancelled';
  issued_at: string;
  paid_at: string | null;
  cancelled_at: string | null;
};

export type BillingPlan = {
  id: string;
  workspace_id: string;
  name: string;
  price_cents: number;
  billing_period: 'weekly' | 'monthly' | 'quarterly' | 'one_time';
  active: boolean;
};

export type DeletionRequest = {
  id: string;
  user_id: string;
  status: 'pending' | 'in_review' | 'approved' | 'rejected' | 'completed';
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
};

const defaultPreferences: UserPreferences = {
  training_updates: true,
  billing_updates: true,
  product_updates: false,
  assessment_updates: true,
};

function throwIfError(error: { message: string } | null) {
  if (error) throw new Error(error.message);
}

export async function loadCoachWorkspaceProfile(client: SupabaseClient, userId: string) {
  const workspaceId = await getCoachWorkspaceId(client, userId);
  const [{ data: workspace, error: workspaceError }, { data: settings, error: settingsError }] = await Promise.all([
    client.from('workspaces').select('id,name').eq('id', workspaceId).single(),
    client.from('workspace_settings')
      .select('presentation,support_whatsapp,support_email,timezone,public_contact_enabled')
      .eq('workspace_id', workspaceId)
      .single(),
  ]);
  throwIfError(workspaceError);
  throwIfError(settingsError);
  if (!workspace || !settings) throw new Error('Consultoria não encontrada.');
  return { ...(settings as Omit<WorkspaceProfile, 'id' | 'name'>), id: workspace.id, name: workspace.name } satisfies WorkspaceProfile;
}

export async function saveCoachWorkspaceProfile(
  client: SupabaseClient,
  workspaceId: string,
  values: Pick<WorkspaceProfile, 'name' | 'presentation' | 'support_whatsapp' | 'support_email' | 'timezone' | 'public_contact_enabled'>,
) {
  const { data, error } = await client.rpc('update_workspace_settings', {
    target_workspace: workspaceId,
    target_name: values.name.trim(),
    target_presentation: values.presentation.trim(),
    target_whatsapp: values.support_whatsapp?.trim() || null,
    target_email: values.support_email?.trim().toLowerCase() || null,
    target_timezone: values.timezone.trim(),
    target_public_contact_enabled: values.public_contact_enabled,
  });
  throwIfError(error);
  return data;
}

export async function loadStudentWorkspaceProfile(client: SupabaseClient, userId: string) {
  const { data: student, error: studentError } = await client.from('students')
    .select('workspace_id')
    .eq('profile_id', userId)
    .maybeSingle();
  throwIfError(studentError);
  if (!student) return null;

  const [{ data: workspace, error: workspaceError }, { data: settings, error: settingsError }] = await Promise.all([
    client.from('workspaces').select('name').eq('id', student.workspace_id).single(),
    client.from('workspace_settings')
      .select('presentation,support_whatsapp,support_email,timezone,public_contact_enabled')
      .eq('workspace_id', student.workspace_id)
      .single(),
  ]);
  throwIfError(workspaceError);
  throwIfError(settingsError);
  if (!workspace || !settings) throw new Error('Consultoria não encontrada.');
  return { ...(settings as Omit<WorkspaceProfile, 'id' | 'name'>), id: student.workspace_id, name: workspace.name } satisfies WorkspaceProfile;
}

export async function loadPublicHelpProfile(client: SupabaseClient) {
  const { data, error } = await client.from('workspace_settings')
    .select('presentation,support_whatsapp,support_email,public_contact_enabled')
    .eq('public_contact_enabled', true)
    .limit(1)
    .maybeSingle();
  throwIfError(error);
  return data as Pick<WorkspaceProfile, 'presentation' | 'support_whatsapp' | 'support_email' | 'public_contact_enabled'> | null;
}

export async function loadUserPreferences(client: SupabaseClient, userId: string): Promise<UserPreferences> {
  const { data, error } = await client.from('user_preferences')
    .select('training_updates,billing_updates,product_updates,assessment_updates')
    .eq('user_id', userId)
    .maybeSingle();
  throwIfError(error);
  return data ? data as UserPreferences : defaultPreferences;
}

export async function saveUserPreferences(client: SupabaseClient, userId: string, values: UserPreferences) {
  const { error } = await client.from('user_preferences').upsert({ user_id: userId, ...values }, { onConflict: 'user_id' });
  throwIfError(error);
}

export async function loadMyProfile(client: SupabaseClient, userId: string) {
  const { data, error } = await client.from('profiles').select('full_name,phone,avatar_path').eq('id', userId).single();
  throwIfError(error);
  return data as { full_name: string | null; phone: string | null; avatar_path: string | null };
}

export async function saveMyProfile(client: SupabaseClient, userId: string, values: { full_name: string; phone: string }) {
  const { error } = await client.from('profiles').update({
    full_name: values.full_name.trim(),
    phone: values.phone.trim() || null,
  }).eq('id', userId);
  throwIfError(error);
}

export async function saveMyAvatarPath(client: SupabaseClient, path: string | null) {
  const { error } = await client.rpc('set_my_profile_avatar', { target_path: path });
  throwIfError(error);
}

export async function loadMyAvatarUrl(client: SupabaseClient, path: string | null) {
  if (!path) return null;
  const { data, error } = await client.storage.from('private-profile-avatars').createSignedUrl(path, 300);
  throwIfError(error);
  return data?.signedUrl ?? null;
}

export async function listInvoices(client: SupabaseClient, workspaceId: string) {
  const { data, error } = await client.from('invoices')
    .select('id,workspace_id,student_id,billing_plan_id,description,amount_cents,currency,due_date,status,issued_at,paid_at,cancelled_at,students(full_name)')
    .eq('workspace_id', workspaceId)
    .order('due_date', { ascending: false });
  throwIfError(error);
  return (data ?? []).map((row) => {
    const joined = row.students;
    const student = Array.isArray(joined) ? joined[0] ?? null : joined;
    return { ...row, students: student } as unknown as Invoice & { students: { full_name: string } | null };
  });
}

export async function listMyInvoices(client: SupabaseClient) {
  const { data, error } = await client.from('invoices')
    .select('id,workspace_id,student_id,billing_plan_id,description,amount_cents,currency,due_date,status,issued_at,paid_at,cancelled_at')
    .order('due_date', { ascending: false });
  throwIfError(error);
  return (data ?? []) as Invoice[];
}

export async function issueInvoice(client: SupabaseClient, values: {
  studentId: string;
  description: string;
  amountCents: number;
  dueDate: string;
  requestId: string;
  billingPlanId?: string | null;
}) {
  const { data, error } = await client.rpc('issue_invoice', {
    target_student: values.studentId,
    invoice_description: values.description.trim(),
    target_amount_cents: values.amountCents,
    target_due_date: values.dueDate,
    client_request_id: values.requestId,
    target_billing_plan: values.billingPlanId ?? null,
  });
  throwIfError(error);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row || typeof row.id !== 'string') throw new Error('A fatura não foi registrada.');
  return row as Invoice;
}

export async function listBillingPlans(client: SupabaseClient, workspaceId: string) {
  const { data, error } = await client.from('billing_plans')
    .select('id,workspace_id,name,price_cents,billing_period,active')
    .eq('workspace_id', workspaceId)
    .order('active', { ascending: false })
    .order('name');
  throwIfError(error);
  return (data ?? []) as BillingPlan[];
}

export async function saveBillingPlan(client: SupabaseClient, values: {
  workspaceId: string;
  planId: string | null;
  name: string;
  priceCents: number;
  period: BillingPlan['billing_period'];
}) {
  const { data, error } = await client.rpc('save_billing_plan', {
    target_workspace: values.workspaceId,
    plan_to_update: values.planId,
    plan_name: values.name.trim(),
    plan_price_cents: values.priceCents,
    plan_period: values.period,
  });
  throwIfError(error);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row || typeof row.id !== 'string') throw new Error('O plano não foi salvo.');
  return row as BillingPlan;
}

export async function archiveBillingPlan(client: SupabaseClient, planId: string) {
  const { data, error } = await client.rpc('archive_billing_plan', { target_plan: planId });
  throwIfError(error);
  return data as BillingPlan;
}

export async function markInvoicePaid(client: SupabaseClient, invoiceId: string) {
  const { data, error } = await client.rpc('mark_invoice_paid', { target_invoice: invoiceId });
  throwIfError(error);
  return data as Invoice;
}

export async function cancelInvoice(client: SupabaseClient, invoiceId: string) {
  const { data, error } = await client.rpc('cancel_invoice', { target_invoice: invoiceId });
  throwIfError(error);
  return data as Invoice;
}

export async function loadMyDeletionRequests(client: SupabaseClient, userId: string) {
  const { data, error } = await client.from('account_deletion_requests')
    .select('id,user_id,status,created_at,updated_at,resolved_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });
  throwIfError(error);
  return (data ?? []) as DeletionRequest[];
}

export async function requestMyAccountDeletion(client: SupabaseClient) {
  const { data, error } = await client.rpc('request_account_deletion');
  throwIfError(error);
  if (typeof data !== 'string') throw new Error('O pedido não foi registrado.');
  return data;
}

export async function listWorkspaceDeletionRequests(client: SupabaseClient, workspaceId: string) {
  const { data: students, error: studentError } = await client.from('students')
    .select('profile_id')
    .eq('workspace_id', workspaceId)
    .not('profile_id', 'is', null);
  throwIfError(studentError);
  const userIds = (students ?? []).map((student: { profile_id: string | null }) => student.profile_id).filter((id): id is string => Boolean(id));
  if (userIds.length === 0) return [] as DeletionRequest[];
  const { data, error } = await client.from('account_deletion_requests')
    .select('id,user_id,status,created_at,updated_at,resolved_at')
    .in('user_id', userIds)
    .order('created_at', { ascending: false });
  throwIfError(error);
  return (data ?? []) as DeletionRequest[];
}

export async function resolveDeletionRequest(client: SupabaseClient, requestId: string, status: 'in_review' | 'approved' | 'rejected' | 'completed', note = '') {
  const { data, error } = await client.rpc('resolve_account_deletion', {
    target_request: requestId,
    next_status: status,
    note: note.trim() || null,
  });
  throwIfError(error);
  return data as DeletionRequest;
}

export function createInvoiceRequestId() {
  return createInviteRequestId();
}

export function formatBrl(amountCents: number) {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(amountCents / 100);
}

export function dateInTimezonePlusDays(timezone: string, days: number, now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? '';
  const localDay = new Date(`${part('year')}-${part('month')}-${part('day')}T12:00:00.000Z`);
  localDay.setUTCDate(localDay.getUTCDate() + days);
  return localDay.toISOString().slice(0, 10);
}
