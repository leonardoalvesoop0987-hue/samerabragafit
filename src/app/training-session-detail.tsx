import { ProtectedArea } from '@/features/auth/protected-area';
import { CoachTrainingSessionDetail } from '@/features/training/coach-training-session-detail';

export default function TrainingSessionDetail() {
  return <ProtectedArea expected="coach"><CoachTrainingSessionDetail /></ProtectedArea>;
}
