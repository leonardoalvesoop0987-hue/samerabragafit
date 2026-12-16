import { ProtectedArea } from '@/features/auth/protected-area';
import { CoachStudentTrainingScreen } from '@/features/training/coach-student-training-screen';

export default function StudentTrainingManagement() {
  return <ProtectedArea expected="coach"><CoachStudentTrainingScreen /></ProtectedArea>;
}
