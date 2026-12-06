import type { SupabaseClient } from '@supabase/supabase-js';

import { getCoachWorkspaceId } from '@/features/coach/student-service';

export type MediaSource =
  | { provider: 'youtube'; videoId: string }
  | { provider: 'mp4'; url: string };

export type TrainingExerciseMedia = {
  id: string;
  provider: 'youtube' | 'mp4';
  source_url: string;
  video_id: string | null;
  approval_status: 'pending' | 'approved' | 'rejected';
  rights_confirmed: boolean;
  created_at: string;
};

export type TrainingExercise = {
  id: string;
  name: string;
  instructions: string;
  training_exercise_media: TrainingExerciseMedia[];
};

export type PublishedTrainingItem = {
  exerciseId: string;
  mediaId?: string | null;
  sets: number;
  reps: string;
  load?: string;
  restSeconds: number;
};

export type StudentTrainingItem = {
  id: string;
  position: number;
  exerciseId: string;
  exerciseName: string;
  instructions: string;
  sets: number;
  reps: string;
  load: string;
  restSeconds: number;
  mediaId: string | null;
  mediaProvider: 'youtube' | 'mp4' | null;
  mediaUrl: string | null;
  mediaVideoId: string | null;
};

export type StudentTrainingRoutine = {
  routineId: string;
  versionId: string;
  version: number;
  title: string;
  notes: string;
  publishedAt: string;
  items: StudentTrainingItem[];
};

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
const YOUTUBE_HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be', 'www.youtu.be']);

export function parseMediaSource(input: string): MediaSource | null {
  try {
    const url = new URL(input.trim());
    if (url.protocol !== 'https:') return null;

    if (YOUTUBE_HOSTS.has(url.hostname.toLowerCase())) {
      const parts = url.pathname.split('/').filter(Boolean);
      const videoId = url.hostname.toLowerCase().includes('youtu.be')
        ? parts[0]
        : url.searchParams.get('v') ?? (['shorts', 'embed', 'live'].includes(parts[0]) ? parts[1] : undefined);
      return videoId && YOUTUBE_ID.test(videoId) ? { provider: 'youtube', videoId } : null;
    }

    if (url.pathname.toLowerCase().endsWith('.mp4')) return { provider: 'mp4', url: url.toString() };
    return null;
  } catch {
    return null;
  }
}

function unwrap<T>(data: T | null, error: { message: string } | null): T {
  if (error) throw new Error(error.message);
  if (data === null) throw new Error('O servidor não retornou os dados esperados.');
  return data;
}

export async function listTrainingExercises(client: SupabaseClient, workspaceId: string) {
  const { data, error } = await client
    .from('training_exercises')
    .select('id,name,instructions,training_exercise_media(id,provider,source_url,video_id,approval_status,rights_confirmed,created_at)')
    .eq('workspace_id', workspaceId)
    .is('archived_at', null)
    .order('name');
  return unwrap(data, error) as unknown as TrainingExercise[];
}

export async function listActiveStudents(client: SupabaseClient, workspaceId: string) {
  const { data, error } = await client
    .from('students')
    .select('id,full_name,email')
    .eq('workspace_id', workspaceId)
    .eq('status', 'active')
    .order('full_name');
  return unwrap(data, error) as unknown as Array<{ id: string; full_name: string; email: string | null }>;
}

export async function createTrainingExercise(
  client: SupabaseClient,
  userId: string,
  name: string,
  instructions: string,
) {
  const workspaceId = await getCoachWorkspaceId(client, userId);
  const { data, error } = await insertTrainingExercise(client, workspaceId, name, instructions);
  return unwrap(data, error) as string;
}

function insertTrainingExercise(client: SupabaseClient, workspaceId: string, name: string, instructions: string) {
  return client.rpc('create_training_exercise', {
    target_workspace: workspaceId,
    exercise_name: name.trim(),
    exercise_instructions: instructions.trim(),
  });
}

export async function addCatalogExercise(
  client: SupabaseClient,
  workspaceId: string,
  name: string,
): Promise<TrainingExercise> {
  const { data, error } = await insertTrainingExercise(client, workspaceId, name, '');
  if (error?.code === '23505') {
    const exercises = await listTrainingExercises(client, workspaceId);
    const existing = exercises.find((exercise) => exercise.name.toLowerCase() === name.toLowerCase());
    if (existing) return existing;
  }
  const id = unwrap(data, error) as string;
  return { id, name, instructions: '', training_exercise_media: [] };
}

export async function addTrainingExerciseMedia(
  client: SupabaseClient,
  exerciseId: string,
  source: MediaSource,
) {
  const { data, error } = await client.rpc('create_training_exercise_media', {
    target_exercise: exerciseId,
    media_provider: source.provider,
    media_video_id: source.provider === 'youtube' ? source.videoId : null,
    media_asset_url: source.provider === 'mp4' ? source.url : null,
    confirm_rights: true,
  });
  return unwrap(data, error) as string;
}

export async function approveTrainingExerciseMedia(client: SupabaseClient, mediaId: string) {
  const { data, error } = await client.rpc('approve_training_exercise_media', { target_media: mediaId });
  return unwrap(data, error) as boolean;
}

export async function publishTrainingRoutine(
  client: SupabaseClient,
  input: {
    studentId: string;
    routineId?: string | null;
    title: string;
    notes: string;
    items: PublishedTrainingItem[];
  },
) {
  const { data, error } = await client.rpc('publish_training_routine', {
    target_student: input.studentId,
    target_routine: input.routineId ?? null,
    routine_title: input.title.trim(),
    routine_notes: input.notes.trim(),
    routine_items: input.items,
  });
  const result = unwrap(data, error) as unknown as Array<{ routine_id: string; version_id: string }>;
  const publication = Array.isArray(result) ? result[0] : result;
  if (!publication?.routine_id || !publication.version_id) throw new Error('A publicação não retornou a versão criada.');
  return publication;
}

export async function getMyTrainingPlan(client: SupabaseClient) {
  const { data, error } = await client.rpc('get_my_training_plan');
  return unwrap(data, error) as unknown as StudentTrainingRoutine[];
}
