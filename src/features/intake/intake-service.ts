import type { SupabaseClient } from '@supabase/supabase-js';
import type { IntakeRow, validateIntake } from './intake-model';

export async function loadMyIntake(client: SupabaseClient, userId: string) {
  const { data: student, error: studentError } = await client.from('students')
    .select('id, workspace_id').eq('profile_id', userId).eq('status', 'active').maybeSingle();
  if (studentError || !student) throw studentError ?? new Error('Vínculo ativo não encontrado.');
  const [profile, settings] = await Promise.all([
    client.from('student_intake_profiles').select('*').eq('student_id', student.id).maybeSingle(),
    client.from('workspace_intake_settings').select('enabled').eq('workspace_id', student.workspace_id).maybeSingle(),
  ]);
  if (profile.error || settings.error) throw profile.error ?? settings.error;
  return { row: profile.data as IntakeRow | null, enabled: settings.data?.enabled === true };
}

export async function saveMyIntake(client: SupabaseClient, payload: ReturnType<typeof validateIntake>['payload'] | null, version: number | null, remove = false) {
  const { data, error } = await client.rpc('save_my_student_intake', {
    payload: payload ? { ...payload, adult_confirmed: true } : null, expected_version: version, remove_profile: remove,
  });
  if (error) throw error;
  return (Array.isArray(data) ? data[0] ?? null : data) as IntakeRow | null;
}

export async function loadStudentIntake(client: SupabaseClient, studentId: string, workspaceId: string) {
  const { data: student, error: studentError } = await client.from('students')
    .select('id, full_name').eq('id', studentId).eq('workspace_id', workspaceId).eq('status', 'active').maybeSingle();
  if (studentError || !student) throw studentError ?? new Error('Aluna ativa não encontrada.');
  const { data, error } = await client.from('student_intake_profiles').select('*')
    .eq('student_id', studentId).eq('workspace_id', workspaceId).maybeSingle();
  if (error) throw error;
  return { name: student.full_name as string, row: data as IntakeRow | null };
}
