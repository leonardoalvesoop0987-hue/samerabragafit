import type { SupabaseClient } from '@supabase/supabase-js';

import { getCoachWorkspaceId } from '@/features/coach/student-service';

export type TrainingSessionHistorySet = {
  exercise_name: string;
  actual_load: string;
  actual_reps: string;
  completed: boolean;
  position: number;
  set_number: number;
};

export type TrainingSessionHistoryEntry = {
  id: string;
  title: string;
  status: 'completed' | 'partial';
  started_at: string;
  ended_at: string;
  duration_seconds: number;
  effort_score: number | null;
  student_note: string;
  coach_response: string;
  feedback_status: 'new' | 'resolved';
  training_session_sets: TrainingSessionHistorySet[];
};

export type TrainingFeedbackInboxEntry = Omit<TrainingSessionHistoryEntry, 'title' | 'training_session_sets'> & {
  student_id: string;
  student_name: string;
};

type SessionRow = Omit<TrainingSessionHistoryEntry, 'title'> & {
  payload: { title?: unknown } | null;
};

function throwIfError(error: { message: string } | null) {
  if (error) throw new Error(error.message);
}

function routineTitle(payload: SessionRow['payload']) {
  return typeof payload?.title === 'string' && payload.title.trim()
    ? payload.title.trim()
    : 'Treino concluído';
}

export async function listMyTrainingSessionHistory(client: SupabaseClient, userId: string) {
  const { data: profile, error: profileError } = await client
    .from('students')
    .select('id')
    .eq('profile_id', userId)
    .eq('status', 'active')
    .maybeSingle();
  throwIfError(profileError);
  const student = profile as unknown as { id: string } | null;
  if (!student?.id) return [] as TrainingSessionHistoryEntry[];

  const { data, error } = await client
    .from('training_sessions')
    .select('id,status,started_at,ended_at,duration_seconds,effort_score,student_note,coach_response,feedback_status,payload,training_session_sets(exercise_name,actual_load,actual_reps,completed,position,set_number)')
    .eq('student_id', student.id)
    .order('ended_at', { ascending: false })
    .limit(100);
  throwIfError(error);

  return ((data ?? []) as unknown as SessionRow[]).map((row) => ({
    ...row,
    title: routineTitle(row.payload),
    training_session_sets: row.training_session_sets ?? [],
  }));
}

export async function listCoachTrainingFeedback(
  client: SupabaseClient,
  userId: string,
  status: 'new' | 'resolved',
) {
  const workspaceId = await getCoachWorkspaceId(client, userId);
  const { data, error } = await client
    .from('training_sessions')
    .select('id,student_id,status,started_at,ended_at,duration_seconds,effort_score,student_note,coach_response,feedback_status')
    .eq('workspace_id', workspaceId)
    .not('student_note', 'eq', '')
    .eq('feedback_status', status)
    .order('ended_at', { ascending: false })
    .limit(100);
  throwIfError(error);

  const sessions = (data ?? []) as unknown as Array<Omit<TrainingFeedbackInboxEntry, 'student_name'>>;
  if (sessions.length === 0) return [] as TrainingFeedbackInboxEntry[];

  const studentIds = [...new Set(sessions.map((session) => session.student_id))];
  const { data: students, error: studentsError } = await client
    .from('students')
    .select('id,full_name')
    .eq('workspace_id', workspaceId)
    .in('id', studentIds);
  throwIfError(studentsError);
  const names = new Map(((students ?? []) as unknown as Array<{ id: string; full_name: string }>).map((student) => [student.id, student.full_name]));

  return sessions.map((session) => ({
    ...session,
    student_name: names.get(session.student_id) ?? 'Aluno',
  }));
}

export async function updateTrainingSessionFeedback(
  client: SupabaseClient,
  sessionId: string,
  response: string,
  resolve: boolean,
) {
  const { data, error } = await client.rpc('update_training_session_feedback', {
    target_session: sessionId,
    reply_text: response.trim(),
    mark_resolved: resolve,
  });
  throwIfError(error);
  if (!data) throw new Error('O servidor não confirmou a resposta ao feedback.');
  return data;
}

export function countSessionsInLastDays(
  sessions: Array<{ ended_at: string }>,
  now = new Date(),
  days = 7,
) {
  const end = now.getTime();
  const start = end - days * 24 * 60 * 60 * 1000;
  return sessions.filter((session) => {
    const endedAt = Date.parse(session.ended_at);
    return Number.isFinite(endedAt) && endedAt >= start && endedAt <= end;
  }).length;
}
