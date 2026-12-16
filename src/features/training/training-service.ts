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
  catalog_key?: string | null;
  training_catalog_recommendations?: CatalogRecommendation | null;
};

export type CatalogRecommendation = { catalog_key: string; exercise_name: string; equipment: string;
  video_id: string; channel: string; duration_seconds: number; review_note: string;
  editorial_status: 'approved' | 'pending' | 'rejected'; embed_checked_at: string | null };

export type PublishedTrainingItem = {
  exerciseId: string;
  mediaId?: string | null;
  sets: number;
  reps: string;
  load?: string;
  restSeconds: number;
  observation?: string;
  sourceItemId?: string;
  demonstrationKind?: 'gif' | 'none' | 'media';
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
  observation?: string;
  demonstrationKind?: 'gif' | 'none' | 'media';
};

export type StudentTrainingRoutine = {
  routineId: string;
  versionId: string;
  version: number;
  title: string;
  notes: string;
  publishedAt: string;
  items: StudentTrainingItem[];
  days?: number[];
  timezone?: string;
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

export function parseYouTubeShort(input: string): string | null {
  try {
    const url = new URL(input.trim());
    if (url.protocol !== 'https:' || url.username || url.password || url.port || !YOUTUBE_HOSTS.has(url.hostname)) return null;

    const isShareLink = url.hostname === 'youtu.be' || url.hostname === 'www.youtu.be';
    const path = url.pathname.match(isShareLink ? /^\/([^/]+)\/?$/ : /^\/shorts\/([^/]+)\/?$/);
    const videoId = path?.[1];
    return videoId && YOUTUBE_ID.test(videoId) ? videoId : null;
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
    .select('id,name,instructions,catalog_key,training_catalog_recommendations(*),training_exercise_media(id,provider,source_url,video_id,approval_status,rights_confirmed,created_at)')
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
    if (existing) { const recommendation = await bindCatalogRecommendation(client, existing.id, name);
      return recommendation ? { ...existing, catalog_key: recommendation.catalog_key, training_catalog_recommendations: recommendation } : existing; }
  }
  const id = unwrap(data, error) as string;
  const recommendation = await bindCatalogRecommendation(client, id, name);
  return { id, name, instructions: '', training_exercise_media: [],
    ...(recommendation ? { catalog_key: recommendation.catalog_key, training_catalog_recommendations: recommendation } : {}) };
}

export async function bindCatalogRecommendation(client: SupabaseClient, exerciseId: string, name: string) {
  const { data, error } = await client.from('training_catalog_recommendations').select('*').eq('exercise_name', name).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const result = await client.rpc('bind_training_catalog', { target_exercise: exerciseId, selected_key: data.catalog_key });
  if (result.error) throw new Error(result.error.message);
  return data as CatalogRecommendation;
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

export async function prepareTrainingShort(client: SupabaseClient, exerciseId: string, videoId: string) {
  const { data, error } = await client.from('training_exercise_media')
    .select('id,approval_status')
    .eq('exercise_id', exerciseId)
    .eq('provider', 'youtube')
    .eq('video_id', videoId)
    .eq('rights_confirmed', true)
    .in('approval_status', ['approved', 'pending'])
    .order('created_at');
  const matches = unwrap(data, error);
  const approved = matches.find((media) => media.approval_status === 'approved');
  if (approved) return approved.id as string;

  const mediaId = matches[0]?.id as string | undefined
    ?? await addTrainingExerciseMedia(client, exerciseId, { provider: 'youtube', videoId });
  await approveTrainingExerciseMedia(client, mediaId);
  return mediaId;
}

export async function prepareRecommendedTrainingMedia(client: SupabaseClient, exerciseId: string) {
  const { data, error } = await client.rpc('prepare_recommended_training_media', {
    target_exercise: exerciseId, confirm_rights: true,
  });
  return unwrap(data, error) as string;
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
  const { data, error } = await client.rpc('get_my_training_plan_v2');
  return unwrap(data, error) as unknown as StudentTrainingRoutine[];
}

export type TrainingDraftRecord = {
  id: string; student_id: string; routine_id: string | null; base_version_id: string | null;
  revision: number; editor_data: Record<string, unknown>; updated_at: string;
};

export async function listCoachTrainingRoutines(client: SupabaseClient, workspaceId: string, studentId: string) {
  const [routines, drafts] = await Promise.all([
    client.from('training_routines').select('id,status,current_version_id,latest_version_number,published_at,title,training_routine_versions(id,version_number,title,notes,published_at,weekdays,training_routine_items(*))')
      .eq('workspace_id', workspaceId).eq('student_id', studentId).order('updated_at', { ascending: false }),
    client.from('training_routine_drafts').select('*').eq('workspace_id', workspaceId).eq('student_id', studentId),
  ]);
  return { routines: unwrap(routines.data, routines.error) as unknown as CoachRoutine[], drafts: unwrap(drafts.data, drafts.error) as TrainingDraftRecord[] };
}

export type CoachRoutine = {
  id: string; title: string; status: 'published' | 'archived'; current_version_id: string;
  latest_version_number: number; published_at: string;
  training_routine_versions: Array<{
    id: string; version_number: number; title: string; notes: string; published_at: string; weekdays: number[];
    training_routine_items: Array<{
      id: string; position: number; exercise_id: string; exercise_name: string; instructions: string;
      sets: number; reps: string; load: string; rest_seconds: number; student_observation: string; media_id: string | null;
      demonstration_kind: 'gif' | 'none' | 'media' | null;
    }>;
  }>;
};

export async function saveTrainingDraft(client: SupabaseClient, input: {
  studentId: string; routineId: string | null; baseVersion: string | null; editor: object; draftId: string | null; revision: number | null;
}) {
  const { data, error } = await client.rpc('save_training_draft', { target_student: input.studentId,
    target_routine: input.routineId, base_version: input.baseVersion, editor: input.editor,
    draft_id: input.draftId, expected_revision: input.revision });
  const result = unwrap(data, error) as unknown as TrainingDraftRecord | TrainingDraftRecord[];
  const row = Array.isArray(result) ? result[0] : result;
  if (!row?.id) throw new Error('O servidor não confirmou o rascunho.');
  return row;
}

export async function publishTrainingRoutineV2(client: SupabaseClient, input: {
  studentId: string; routineId: string | null; baseVersion: string | null; title: string; notes: string;
  items: PublishedTrainingItem[]; days: number[]; requestId: string; draftId: string | null; revision: number | null;
}) {
  const { data, error } = await client.rpc('publish_training_routine_v2', { target_student: input.studentId,
    target_routine: input.routineId, base_version: input.baseVersion, routine_title: input.title,
    routine_notes: input.notes, routine_items: input.items, selected_days: input.days, request_id: input.requestId,
    draft_id: input.draftId, expected_revision: input.revision });
  const rows = unwrap(data, error) as Array<{ routine_id: string; version_id: string }>;
  if (!rows[0]) throw new Error('A publicação não retornou a versão criada.');
  return rows[0];
}

export async function trainingAction(client: SupabaseClient, action: 'archive' | 'discard' | 'exercise', args: Record<string, unknown>) {
  const name = { archive: 'archive_training_routine', discard: 'discard_training_draft', exercise: 'update_training_exercise' }[action];
  const { data, error } = await client.rpc(name, args);
  return unwrap(data, error);
}
