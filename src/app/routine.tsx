import { ProtectedArea } from '@/features/auth/protected-area';
import { RoutineEditorScreen } from '@/features/training/training-screens';

export default function PrivateRoutine() {
  return <ProtectedArea expected="coach"><RoutineEditorScreen /></ProtectedArea>;
}
