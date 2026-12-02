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

export async function createStudentInvite(client: SupabaseClient, userId: string, input: { name: string; email: string; phone?: string }) {
  const workspaceId = await getCoachWorkspaceId(client, userId);
  const { data: studentId, error: studentError } = await client.rpc('create_student', {
    target_workspace: workspaceId,
    student_name: input.name.trim(),
    student_email: input.email.trim().toLowerCase(),
    student_phone: input.phone?.trim() || null,
  });
  if (studentError || typeof studentId !== 'string') throw studentError ?? new Error('Student record was not created');

  const { data, error } = await client.rpc('create_student_invite', { target_student: studentId });
  if (error) throw error;
  const invitation = Array.isArray(data) ? data[0] : data;
  if (!invitation || typeof invitation.token !== 'string') throw new Error('Invitation was not created');
  return invitation.token;
}
