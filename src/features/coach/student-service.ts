import type { SupabaseClient } from '@supabase/supabase-js';

export async function getCoachWorkspaceId(client: SupabaseClient, userId: string) {
  const { data: ownedWorkspace, error: ownerError } = await client
    .from('workspaces')
    .select('id')
    .eq('owner_id', userId)
    .maybeSingle();
  if (ownerError) throw ownerError;
  if (ownedWorkspace) return ownedWorkspace.id;

  const { data: staff, error: staffError } = await client
    .from('staff_memberships')
    .select('workspace_id')
    .eq('user_id', userId)
    .eq('status', 'active')
    .limit(1)
    .maybeSingle();
  if (staffError) throw staffError;
  if (!staff) throw new Error('No active workspace membership');
  return staff.workspace_id;
}

export type StudentInviteRequestResult = {
  studentId: string;
  inviteId: string | null;
  token: string | null;
  expiresAt: string | null;
  created: boolean;
  replayed: boolean;
  existing: boolean;
};

export async function createStudentInvite(
  client: SupabaseClient,
  userId: string,
  input: { name: string; email: string; phone?: string },
  requestId: string,
): Promise<StudentInviteRequestResult> {
  const workspaceId = await getCoachWorkspaceId(client, userId);
  const { data, error } = await client.rpc('create_student_invite_request', {
    target_workspace: workspaceId,
    client_request_id: requestId,
    student_name: input.name.trim(),
    student_email: input.email.trim().toLowerCase(),
    student_phone: input.phone?.trim() || null,
  });
  if (error) throw error;
  const invitation = Array.isArray(data) ? data[0] : data;
  if (!invitation || typeof invitation.student_id !== 'string') throw new Error('Invitation request was not recorded');
  return {
    studentId: invitation.student_id,
    inviteId: typeof invitation.invite_id === 'string' ? invitation.invite_id : null,
    token: typeof invitation.token === 'string' ? invitation.token : null,
    expiresAt: typeof invitation.expires_at === 'string' ? invitation.expires_at : null,
    created: invitation.created === true,
    replayed: invitation.replayed === true,
    existing: invitation.existing === true,
  };
}

export async function reissueStudentInvite(client: SupabaseClient, studentId: string) {
  const { data, error } = await client.rpc('create_student_invite', { target_student: studentId });
  if (error) throw error;
  const invitation = Array.isArray(data) ? data[0] : data;
  if (!invitation || typeof invitation.token !== 'string') throw new Error('Invitation was not created');
  return { inviteId: invitation.invite_id as string, token: invitation.token as string, expiresAt: invitation.expires_at as string };
}

export function createInviteRequestId() {
  const cryptoApi = globalThis.crypto;
  if (typeof cryptoApi?.randomUUID === 'function') return cryptoApi.randomUUID();
  const bytes = new Uint8Array(16);
  if (typeof cryptoApi?.getRandomValues === 'function') cryptoApi.getRandomValues(bytes);
  else bytes.forEach((_, index) => { bytes[index] = Math.floor(Math.random() * 256); });
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
