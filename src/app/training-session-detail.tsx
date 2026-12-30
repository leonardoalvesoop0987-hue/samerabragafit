import { useLocalSearchParams } from 'expo-router';
import { isAllowedPushPath } from '@/lib/push-routes';
import { ProtectedArea } from '@/features/auth/protected-area';
import { CoachTrainingSessionDetail } from '@/features/training/coach-training-session-detail';

export default function TrainingSessionDetail() {
  const { sessionId } = useLocalSearchParams<{ sessionId?: string }>();
  const path = typeof sessionId === 'string' ? `/training-session-detail?sessionId=${sessionId}` : '';
  return <ProtectedArea expected="coach" returnTo={isAllowedPushPath(path) ? path : '/painel'}><CoachTrainingSessionDetail /></ProtectedArea>;
}
